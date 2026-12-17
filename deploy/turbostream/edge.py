#!/usr/bin/env python3
"""Install, validate, rollback, and auto-sync the dedicated ticket-only Turbo Edge."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time

APP = "riffan-riffan-8hyrnl"
EDGE = "riffan-turbo-edge"
GATEWAY = "riffan-turbostream"
HOST = "riffantv.duckdns.org"
ROUTER = Path("/etc/dokploy/traefik/dynamic/riffan-turbo-edge.yml")
PRIVATE = Path("/root/.riffan-turbo-edge/turbostream-private.json")
PRIVATE_ENV = Path("/root/.riffan-turbo-edge/edge.env")
STATE_DIR = Path("/root/.riffan-turbo-edge/state")
PREFIX = "/api/turbostream/media/"
SYSTEMD_SERVICE = Path("/etc/systemd/system/riffan-turbo-edge-sync.service")
SYSTEMD_TIMER = Path("/etc/systemd/system/riffan-turbo-edge-sync.timer")

FORWARDED_ENV_KEYS = [
    "REDIS_URL",
    "REDIS_HOST",
    "REDIS_PORT",
    "REDIS_USER",
    "REDIS_PASSWORD",
    "REDIS_DB",
    "REDIS_TLS",
    "REDIS_KEY_PREFIX",
    "TURBOSTREAM_TULIPROX_ENABLED",
    "TURBOSTREAM_DIRECT_ENABLED",
    "TURBOSTREAM_DIRECT_LIVE_ENABLED",
    "TURBOSTREAM_DIRECT_VOD_ENABLED",
    "TURBOSTREAM_VOD_ENABLED",
    "TURBOSTREAM_PREWARM_ENABLED",
    "TURBOSTREAM_RECOVERY_ENABLED",
    "TURBOSTREAM_DIRECT_ALLOWED_HOSTS",
    "AUTHORIZED_VOD_MEDIA_HOSTS",
    "RBTV_AUTHORIZED_STREAM_HOSTS",
    "TURBOSTREAM_MAX_IN_FLIGHT",
    "TURBOSTREAM_DIRECT_MAX_CONNECTIONS",
    "TURBOSTREAM_CACHE_MAX_BYTES",
    "TURBOSTREAM_CACHE_MAX_ENTRIES",
    "TURBOSTREAM_PREWARM_CONCURRENCY",
]


def docker(*args):
    p = subprocess.run(["docker", *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    if p.returncode:
        raise RuntimeError("Docker failed: " + args[0])
    return p.stdout


def atomic(path, data, mode):
    tmp = path.with_suffix(path.suffix + ".tmp")
    fd = os.open(tmp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, mode)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.replace(tmp, path)
    finally:
        if tmp.exists():
            tmp.unlink()


def read_app_forwarded_env(app_id):
    script = (
        "const ks=" + json.dumps(FORWARDED_ENV_KEYS) + ";"
        "const out=ks.filter(k=>process.env[k]!==undefined&&String(process.env[k]).trim()!=='')"
        ".map(k=>k+'='+String(process.env[k]).replace(/[\\r\\n]/g,''));"
        "process.stdout.write(out.join('\\n'));"
    )
    raw = docker("exec", app_id, "node", "-e", script)
    return raw.strip() + (b"\n" if raw.strip() else b"")


def read_container_stats(container_names):
    stats = {}
    if not container_names:
        return stats
    try:
        out = docker(
            "stats",
            "--no-stream",
            "--format",
            "{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.MemPerc}}",
            *container_names,
        ).decode("utf-8", "replace")
        for line in out.splitlines():
            parts = line.split("|")
            if len(parts) == 4:
                stats[parts[0]] = {
                    "cpu": parts[1].strip(),
                    "mem": parts[2].strip(),
                    "mem_pct": parts[3].strip(),
                }
    except RuntimeError:
        pass
    return stats


def rollback():
    if ROUTER.exists():
        ROUTER.unlink()
    if docker("ps", "-aq", "--filter", "name=^/" + EDGE + "$").strip():
        docker("rm", "-f", EDGE)
    if PRIVATE.exists():
        PRIVATE.unlink()
    if PRIVATE_ENV.exists():
        PRIVATE_ENV.unlink()
    print("Dedicated edge removed; normal application router retained.")


def status(quiet_return=False):
    # Read-only checks; never display gateway paths, keys or environment values.
    ids = docker("ps", "-q", "--filter", "label=com.docker.swarm.service.name=" + APP).decode().split()
    edge_ids = docker("ps", "-q", "--filter", "name=^/" + EDGE + "$").decode().split()
    edge_all_ids = docker("ps", "-aq", "--filter", "name=" + EDGE).decode().split()
    gw_ids = docker("ps", "-q", "--filter", "name=^/" + GATEWAY + "$").decode().split()
    gw_all_ids = docker("ps", "-aq", "--filter", "name=" + GATEWAY).decode().split()
    result = {
        "app_tasks": len(ids),
        "edge_running": len(edge_ids) == 1,
        "edge_containers_total": len(edge_all_ids),
        "gateway_running": len(gw_ids) == 1,
        "gateway_containers_total": len(gw_all_ids),
        "duplicate_containers_detected": len(edge_all_ids) > 1 or len(gw_all_ids) > 1 or len(ids) > 1,
        "public_router_present": ROUTER.is_file(),
        "auto_refresh_timer_installed": SYSTEMD_TIMER.is_file(),
    }
    if len(gw_ids) == 1:
        try:
            result["gateway_health"] = docker(
                "inspect",
                "--format",
                "{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}",
                gw_ids[0],
            ).decode().strip()
        except RuntimeError:
            result["gateway_health"] = "unknown"
    if len(ids) == 1:
        image = docker("inspect", "--format", "{{.Image}}", ids[0]).decode().strip()
        result["app_health"] = docker(
            "inspect",
            "--format",
            "{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}",
            ids[0],
        ).decode().strip()
        result["app_mode_enabled"] = (
            docker("exec", ids[0], "sh", "-c", 'printf "%s" "${TURBOSTREAM_MODE:-off}"').decode() == "on"
        )
        result["app_edge_handoff_enabled"] = (
            docker("exec", ids[0], "sh", "-c", 'printf "%s" "${TURBOSTREAM_EDGE_ENABLED:-0}"').decode()
            in ("1", "true", "on")
        )
        try:
            raw = docker("exec", ids[0], "cat", "/app/data/turbostream-private.json")
            doc = json.loads(raw)
            result["approved_route_count"] = sum(
                r.get("audience") == "public-authorized" for r in doc["routes"]
            )
            if PRIVATE.is_file():
                result["private_map_matches_app"] = PRIVATE.read_bytes() == raw
            if len(edge_ids) == 1:
                result["edge_map_matches_app"] = (
                    docker("exec", EDGE, "cat", "/run/turbo-private.json") == raw
                )
        except (RuntimeError, ValueError, KeyError, OSError, TypeError):
            result["private_map_check_failed"] = True
        try:
            expected_env = read_app_forwarded_env(ids[0])
            current_env = PRIVATE_ENV.read_bytes() if PRIVATE_ENV.is_file() else b""
            result["edge_env_matches_app"] = current_env == expected_env
        except (RuntimeError, OSError):
            result["edge_env_matches_app"] = False
        if len(edge_ids) == 1:
            result["same_image"] = docker("inspect", "--format", "{{.Image}}", EDGE).decode().strip() == image
            try:
                edge_mounts = json.loads(docker("inspect", "--format", "{{json .Mounts}}", EDGE).decode())
                result["edge_state_dir_mounted"] = any(
                    m.get("Destination") == "/run/turbo-state" and m.get("RW") for m in edge_mounts
                )
            except (RuntimeError, ValueError, TypeError):
                result["edge_state_dir_mounted"] = False
            result["version_drift"] = (
                not result.get("same_image", False)
                or not result.get("edge_map_matches_app", False)
                or not result.get("edge_env_matches_app", False)
                or not result.get("edge_state_dir_mounted", False)
            )
            result["needs_refresh"] = bool(result["version_drift"])
        else:
            result["needs_refresh"] = bool(result.get("app_mode_enabled") and result.get("app_edge_handoff_enabled"))
    if len(edge_ids) == 1:
        try:
            raw_health = docker(
                "exec",
                EDGE,
                "node",
                "-e",
                "fetch('http://127.0.0.1:3002/health',{signal:AbortSignal.timeout(2000)}).then(async r=>process.stdout.write(JSON.stringify({status:r.status,body:await r.json().catch(()=>null)}))).catch(()=>process.exit(1))",
            )
            parsed_health = json.loads(raw_health)
            result["edge_health_http"] = int(parsed_health["status"])
            body = parsed_health.get("body")
            if isinstance(body, dict):
                for key in (
                    "redisBreakerSyncReady",
                    "coolingRoutes",
                    "directPreferredRoutes",
                    "directPromotions",
                    "directDelivered",
                    "cacheHitRatioPct",
                    "verifiedMediaSegments",
                    "verifiedMediaBytes",
                    "partialRangeSegments",
                    "truncatedTransfersDetected",
                    "rangeMismatchesBlocked",
                    "skippedRedundantProbes",
                    "abortedOrphanLoads",
                    "prewarmStarted",
                    "prewarmSucceeded",
                    "active",
                    "featureFlags",
                ):
                    if key in body:
                        result["edge_" + key] = body[key]
        except (RuntimeError, ValueError, KeyError, TypeError):
            result["edge_health_http"] = None
        try:
            docker(
                "exec",
                EDGE,
                "node",
                "-e",
                "const net=require('node:net');const s=net.connect({host:'riffan-turbostream',port:8901,timeout:1500},()=>{s.destroy();process.exit(0);});s.on('error',()=>process.exit(1));s.on('timeout',()=>{s.destroy();process.exit(1);});",
            )
            result["edge_gateway_reachable"] = True
        except RuntimeError:
            result["edge_gateway_reachable"] = False

    stat_targets = []
    if len(ids) == 1:
        stat_targets.append(ids[0])
    if len(edge_ids) == 1:
        stat_targets.append(EDGE)
    if len(gw_ids) == 1:
        stat_targets.append(GATEWAY)
    if stat_targets and not quiet_return:
        result["resources"] = read_container_stats(stat_targets)

    if quiet_return:
        return result
    print(json.dumps(result, indent=2))
    print("Read-only status. Health is not proof of media playback.")
    return result


def existing_https_router():
    try:
        import yaml
    except ImportError:
        raise RuntimeError("Install python3-yaml for safe Dokploy router inspection")
    original = ROUTER.parent / (APP + ".yml")
    try:
        doc = yaml.safe_load(original.read_text())
        routers = doc["http"]["routers"]
        matches = [
            r
            for r in routers.values()
            if r.get("rule") == "Host(" + chr(96) + HOST + chr(96) + ")"
            and "websecure" in r.get("entryPoints", [])
            and "tls" in r
        ]
        if len(matches) != 1:
            raise ValueError()
        selected = matches[0]
        if selected.get("middlewares"):
            raise RuntimeError("Custom HTTPS middleware requires manual edge review")
        tls = selected["tls"]
        if not isinstance(tls, dict):
            raise ValueError()
        priority = max(1000, int(selected.get("priority", 0)) + 1)
        return selected["entryPoints"], tls, priority
    except RuntimeError:
        raise
    except Exception:
        raise RuntimeError("Cannot verify the original Dokploy HTTPS router; no changes made")


def preflight():
    if not ROUTER.parent.is_dir():
        raise RuntimeError("Dokploy dynamic directory not found")
    entrypoints, tls, priority = existing_https_router()
    gw_ids = docker("ps", "-q", "--filter", "name=^/" + GATEWAY + "$").decode().split()
    if len(gw_ids) != 1:
        raise RuntimeError("Expected exactly one running Tuliprox gateway container (" + GATEWAY + ")")
    gw_all = docker("ps", "-aq", "--filter", "name=" + GATEWAY).decode().split()
    if len(gw_all) > 1:
        raise RuntimeError("Duplicate Tuliprox gateway containers detected; resolve duplicates before refreshing edge")
    edge_all = docker("ps", "-aq", "--filter", "name=" + EDGE).decode().split()
    if len(edge_all) > 1:
        raise RuntimeError("Duplicate Turbo Edge containers detected; clean up duplicates first")
    ids = docker("ps", "-q", "--filter", "label=com.docker.swarm.service.name=" + APP).decode().split()
    if len(ids) != 1:
        raise RuntimeError("Expected exactly one running Riffan task")
    app = ids[0]
    if docker("inspect", "--format", "{{.State.Health.Status}}", app).decode().strip() != "healthy":
        raise RuntimeError("Riffan task is not healthy; existing edge left unchanged")
    entrypoint = None
    for candidate in ("/app/dist-server/server/turboEdgeServer.mjs", "/app/dist-server/turboEdgeServer.mjs"):
        try:
            docker("exec", app, "test", "-f", candidate)
            entrypoint = candidate
            break
        except RuntimeError:
            pass
    if entrypoint is None:
        raise RuntimeError("Turbo Edge bundle not found in deployed image")
    mode = docker("exec", app, "sh", "-c", 'printf "%s" "${TURBOSTREAM_MODE:-off}"').decode()
    if mode != "on":
        raise RuntimeError("Provision approved media and deploy Riffan with TURBOSTREAM_MODE=on first")
    override = docker(
        "exec",
        app,
        "sh",
        "-c",
        'test -z "$TURBOSTREAM_ROUTES_JSON" && test -z "$TURBOSTREAM_TICKET_KEY" && test -z "$TURBOSTREAM_PRIVATE_FILE" && printf yes',
    )
    if override != b"yes":
        raise RuntimeError("Use the shared private route file without environment overrides")
    raw = docker("exec", app, "cat", "/app/data/turbostream-private.json")
    doc = json.loads(raw)
    if len(raw) > 1_100_000 or not re.fullmatch(r"[a-fA-F0-9]{64}", doc.get("key", "")) or not doc.get("routes"):
        raise RuntimeError("Valid approved route map required")
    image = docker("inspect", "--format", "{{.Image}}", app).decode().strip()
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", image):
        raise RuntimeError("Invalid local image ID")
    forwarded_env = read_app_forwarded_env(app)
    return entrypoints, tls, priority, entrypoint, raw, image, forwarded_env


def start_and_verify_edge(entrypoints, tls, priority, entrypoint, raw, image, forwarded_env):
    PRIVATE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(PRIVATE.parent, 0o700)
    STATE_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(STATE_DIR, 0o700)
    atomic(PRIVATE, raw, 0o600)
    run_args = [
        "run",
        "-d",
        "--init",
        "--name",
        EDGE,
        "--network",
        "dokploy-network",
        "--restart",
        "unless-stopped",
        "--memory",
        "384m",
        "--cpus",
        "0.75",
        "--pids-limit",
        "128",
        "--security-opt",
        "no-new-privileges",
        "--cap-drop",
        "ALL",
        "--mount",
        "type=bind,src=" + str(PRIVATE) + ",dst=/run/turbo-private.json,readonly",
        "--mount",
        "type=bind,src=" + str(STATE_DIR) + ",dst=/run/turbo-state",
        "-e",
        "TURBOSTREAM_MODE=on",
        "-e",
        "TURBOSTREAM_PRIVATE_FILE=/run/turbo-private.json",
        "-e",
        "DATA_DIR=/run/turbo-state",
        "-e",
        "PUBLIC_BASE_URL=https://" + HOST,
        "-e",
        "NODE_OPTIONS=--max-old-space-size=192",
    ]
    if forwarded_env.strip():
        atomic(PRIVATE_ENV, forwarded_env, 0o600)
        run_args += ["--env-file", str(PRIVATE_ENV)]
    elif PRIVATE_ENV.exists():
        PRIVATE_ENV.unlink()
    run_args += [
        "--health-cmd",
        'node -e "fetch(\'http://127.0.0.1:3002/health\').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"',
        "--health-interval",
        "10s",
        "--health-timeout",
        "3s",
        "--health-retries",
        "3",
        "--entrypoint",
        "node",
        image,
        entrypoint,
    ]
    docker(*run_args)
    for _ in range(25):
        try:
            docker(
                "exec",
                EDGE,
                "node",
                "-e",
                "fetch('http://127.0.0.1:3002/health',{signal:AbortSignal.timeout(2000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))",
            )
            break
        except RuntimeError:
            time.sleep(2)
    else:
        raise RuntimeError("Edge did not become ready")

    cfg = {
        "http": {
            "routers": {
                "riffan-turbo-edge-router": {
                    "rule": "Host(" + chr(96) + HOST + chr(96) + ") && PathPrefix(" + chr(96) + PREFIX + chr(96) + ")",
                    "entryPoints": entrypoints,
                    "priority": priority,
                    "tls": tls,
                    "service": "riffan-turbo-edge-failover",
                }
            },
            "services": {
                "riffan-turbo-edge-failover": {
                    "failover": {
                        "service": "riffan-turbo-edge-primary",
                        "fallback": "riffan-turbo-edge-backup",
                    }
                },
                "riffan-turbo-edge-primary": {
                    "loadBalancer": {
                        "servers": [{"url": "http://" + EDGE + ":3002"}],
                        "healthCheck": {"path": "/health", "interval": "5s", "timeout": "2s"},
                    }
                },
                "riffan-turbo-edge-backup": {
                    "loadBalancer": {"servers": [{"url": "http://" + APP + ":3000"}]}
                },
            },
        }
    }
    atomic(ROUTER, json.dumps(cfg).encode(), 0o644)
    for _ in range(15):
        probe = subprocess.run(
            [
                "curl",
                "-sS",
                "--max-time",
                "5",
                "--resolve",
                HOST + ":443:127.0.0.1",
                "-D",
                "-",
                "-o",
                "/dev/null",
                "https://" + HOST + PREFIX + "invalid-test-ticket",
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        if (
            probe.returncode == 0
            and re.search(rb"(?im)^x-riffan-turbo-edge:\s*1\s*$", probe.stdout)
            and re.search(rb"(?m)^HTTP/\S+\s+404\b", probe.stdout)
        ):
            return
        time.sleep(2)
    raise RuntimeError("HTTPS edge smoke test failed")


def apply():
    if ROUTER.exists() or PRIVATE.exists() or docker("ps", "-aq", "--filter", "name=^/" + EDGE + "$").strip():
        raise RuntimeError("Existing edge found; use refresh for a deployed edge")
    entrypoints, tls, priority, entrypoint, raw, image, forwarded_env = preflight()
    try:
        start_and_verify_edge(entrypoints, tls, priority, entrypoint, raw, image, forwarded_env)
        print("Edge active. Invalid ticket rejected. No public admin route.")
    except BaseException:
        rollback()
        raise


def snapshot_previous_edge():
    ids = docker("ps", "-q", "--filter", "name=^/" + EDGE + "$").decode().split()
    if len(ids) != 1 or not PRIVATE.is_file():
        return None
    try:
        prev_image = docker("inspect", "--format", "{{.Image}}", EDGE).decode().strip()
        prev_args = json.loads(docker("inspect", "--format", "{{json .Args}}", EDGE).decode().strip())
        prev_entry = prev_args[0] if isinstance(prev_args, list) and prev_args else "/app/dist-server/server/turboEdgeServer.mjs"
        return {
            "image": prev_image,
            "entrypoint": prev_entry,
            "raw": PRIVATE.read_bytes(),
            "env": PRIVATE_ENV.read_bytes() if PRIVATE_ENV.is_file() else b"",
            "router": ROUTER.read_bytes() if ROUTER.is_file() else None,
        }
    except Exception:
        return None


def refresh():
    # Validate the new deployment before changing the existing edge.
    entrypoints, tls, priority, entrypoint, raw, image, forwarded_env = preflight()
    ids = docker("ps", "-q", "--filter", "name=^/" + EDGE + "$").decode().split()
    current_env = PRIVATE_ENV.read_bytes() if PRIVATE_ENV.is_file() else b""
    if len(ids) == 1 and ROUTER.is_file() and PRIVATE.is_file():
        try:
            edge_mounts = json.loads(docker("inspect", "--format", "{{json .Mounts}}", EDGE).decode())
            has_state_mount = any(
                m.get("Destination") == "/run/turbo-state" and m.get("RW") for m in edge_mounts
            )
            if (
                docker("inspect", "--format", "{{.Image}}", EDGE).decode().strip() == image
                and docker("inspect", "--format", "{{.State.Health.Status}}", EDGE).decode().strip() == "healthy"
                and PRIVATE.read_bytes() == raw
                and current_env == forwarded_env
                and has_state_mount
                and docker("exec", EDGE, "cat", "/run/turbo-private.json") == raw
            ):
                print("Edge already matches the healthy application image, env, state mount, and map.")
                return
        except (RuntimeError, OSError, ValueError, TypeError):
            pass

    prev = snapshot_previous_edge()
    rollback()
    try:
        start_and_verify_edge(entrypoints, tls, priority, entrypoint, raw, image, forwarded_env)
        print("Edge active. Invalid ticket rejected. No public admin route.")
    except BaseException:
        rollback()
        if prev is not None:
            print("New edge validation failed; restoring previous healthy edge...", file=sys.stderr)
            try:
                start_and_verify_edge(
                    entrypoints,
                    tls,
                    priority,
                    prev["entrypoint"],
                    prev["raw"],
                    prev["image"],
                    prev["env"],
                )
                print("Previous edge restored successfully.", file=sys.stderr)
            except BaseException:
                rollback()
                print("Previous edge restore failed; main application router remains active.", file=sys.stderr)
        raise


def auto_refresh():
    """Idempotent hook for Dokploy Auto Deploy sync: only refreshes when healthy, drifted, and idle."""
    st = status(quiet_return=True)
    if st.get("app_tasks") != 1 or st.get("app_health") != "healthy":
        return
    if not st.get("app_mode_enabled") or not st.get("app_edge_handoff_enabled"):
        return
    if not st.get("needs_refresh") and st.get("edge_running") and st.get("edge_health_http") == 200:
        return
    if st.get("edge_running") and int(st.get("edge_active") or 0) > 0:
        print("Deferring edge auto-refresh while active playback streams are in flight.")
        return
    refresh()


def install_auto_refresh():
    script_path = Path(__file__).resolve()
    service_body = (
        "[Unit]\n"
        "Description=RiffanTV Turbo Edge post-deploy sync\n"
        "After=docker.service\n\n"
        "[Service]\n"
        "Type=oneshot\n"
        f"ExecStart=/usr/bin/python3 {script_path} --auto-refresh\n"
    ).encode()
    timer_body = (
        "[Unit]\n"
        "Description=Check every 60s for Dokploy Auto Deploy updates to sync RiffanTV Turbo Edge\n\n"
        "[Timer]\n"
        "OnBootSec=45s\n"
        "OnUnitActiveSec=60s\n"
        "AccuracySec=10s\n"
        "Unit=riffan-turbo-edge-sync.service\n\n"
        "[Install]\n"
        "WantedBy=timers.target\n"
    ).encode()
    atomic(SYSTEMD_SERVICE, service_body, 0o644)
    atomic(SYSTEMD_TIMER, timer_body, 0o644)
    for cmd in (
        ["systemctl", "daemon-reload"],
        ["systemctl", "enable", "--now", "riffan-turbo-edge-sync.timer"],
    ):
        p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
        if p.returncode:
            raise RuntimeError("systemd failed: " + " ".join(cmd))
    print("Automated Edge post-deploy sync installed (60s timer, rollback-safe).")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--apply", action="store_true")
    g.add_argument("--rollback", action="store_true")
    g.add_argument("--refresh", action="store_true", help="Synchronize edge with the healthy deployed application (with rollback)")
    g.add_argument("--auto-refresh", action="store_true", help="Idempotent post-deploy sync for Dokploy Auto Deploy")
    g.add_argument("--install-auto-refresh", action="store_true", help="Install systemd timer to auto-sync Edge after Dokploy deploys")
    g.add_argument("--status", action="store_true", help="Read-only version, route-map, flags, resources and health checks")
    a = p.parse_args()
    try:
        if a.apply:
            apply()
        elif a.rollback:
            rollback()
        elif a.refresh:
            refresh()
        elif a.auto_refresh:
            auto_refresh()
        elif a.install_auto_refresh:
            install_auto_refresh()
        else:
            status()
    except Exception as e:
        print("Edge operation stopped:", type(e).__name__, file=sys.stderr)
        if isinstance(e, RuntimeError):
            print(str(e), file=sys.stderr)
        sys.exit(1)
