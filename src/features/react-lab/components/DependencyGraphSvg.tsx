import React from 'react';
import type { DependencyGraphReport } from '../types';

interface DependencyGraphSvgProps {
  graph: DependencyGraphReport;
  activeFile?: string;
  onSelectFile?: (file: string) => void;
}

interface PositionedNode {
  id: string;
  label: string;
  layer: 'types' | 'domain' | 'hooks' | 'ui';
  x: number;
  y: number;
  w: number;
  h: number;
  inCycle: boolean;
}

function classifyLayer(filePath: string): PositionedNode['layer'] {
  if (filePath.startsWith('domain/') || filePath.includes('/domain/')) return 'domain';
  if (filePath.startsWith('hooks/') || filePath.includes('/hooks/')) return 'hooks';
  if (filePath === 'types.ts' || filePath.endsWith('/types.ts')) return 'types';
  return 'ui';
}

export const DependencyGraphSvg: React.FC<DependencyGraphSvgProps> = ({
  graph,
  activeFile,
  onSelectFile,
}) => {
  if (!graph || graph.nodes.length === 0) {
    return (
      <div className="rounded-lg border border-[#1F1F1F] bg-[#000000] p-4 text-xs text-[#A3A3A3]">
        Ejecuta o edita un archivo para visualizar el grafo AST de dependencias.
      </div>
    );
  }

  const cycleNodeSet = new Set<string>();
  const cycleEdgeSet = new Set<string>();
  for (const cycle of graph.cycles) {
    for (let i = 0; i < cycle.length; i += 1) {
      cycleNodeSet.add(cycle[i]);
      if (i < cycle.length - 1) {
        cycleEdgeSet.add(`${cycle[i]}->${cycle[i + 1]}`);
      }
    }
  }

  const buckets: Record<PositionedNode['layer'], string[]> = {
    types: [],
    domain: [],
    hooks: [],
    ui: [],
  };
  for (const n of graph.nodes) {
    buckets[classifyLayer(n)].push(n);
  }

  const layerOrder: PositionedNode['layer'][] = ['types', 'domain', 'hooks', 'ui'];
  const nonEmptyLayers = layerOrder.filter((l) => buckets[l].length > 0);
  const colWidth = 175;
  const nodeW = 148;
  const nodeH = 34;
  const rowGap = 52;
  const padX = 16;
  const padY = 34;

  const maxRows = Math.max(1, ...nonEmptyLayers.map((l) => buckets[l].length));
  const svgW = Math.max(460, nonEmptyLayers.length * colWidth + padX * 2);
  const svgH = Math.max(156, maxRows * rowGap + padY + 18);

  const positioned = new Map<string, PositionedNode>();
  nonEmptyLayers.forEach((layer, colIdx) => {
    const list = buckets[layer];
    list.forEach((id, rowIdx) => {
      const shortName = id.split('/').slice(-1)[0] || id;
      positioned.set(id, {
        id,
        label: shortName.length > 20 ? `${shortName.slice(0, 18)}..` : shortName,
        layer,
        x: padX + colIdx * colWidth,
        y: padY + rowIdx * rowGap,
        w: nodeW,
        h: nodeH,
        inCycle: cycleNodeSet.has(id),
      });
    });
  });

  const layerTitles: Record<PositionedNode['layer'], string> = {
    types: 'Contratos',
    domain: 'Domain (TS)',
    hooks: 'Hooks',
    ui: 'UI (.tsx)',
  };

  return (
    <div className="rounded-lg border border-[#1F1F1F] bg-[#000000] p-3">
      <div className="mb-2 flex items-center justify-between gap-2 text-xs text-[#A3A3A3]">
        <span className="font-medium text-[#F5F5F5]">Grafo AST de Módulos</span>
        <span className="font-mono tabular-nums">
          {graph.nodes.length} nodos · {graph.edges.length} enlaces
          {graph.cycles.length > 0 ? ` · ${graph.cycles.length} ciclo(s)` : ' · Acíclico'}
        </span>
      </div>
      <div className="overflow-x-auto custom-scrollbar">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full min-w-[440px] h-auto select-none"
          role="img"
          aria-label="Grafo de dependencias AST entre capas"
        >
          <defs>
            <marker
              id="rtv-arrow-clean"
              markerWidth="7"
              markerHeight="7"
              refX="6"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 0, 7 3.5, 0 7" fill="#525252" />
            </marker>
            <marker
              id="rtv-arrow-cycle"
              markerWidth="7"
              markerHeight="7"
              refX="6"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 0, 7 3.5, 0 7" fill="#EF4444" />
            </marker>
          </defs>

          {nonEmptyLayers.map((layer, colIdx) => (
            <text
              key={layer}
              x={padX + colIdx * colWidth}
              y={18}
              fill="#737373"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {layerTitles[layer]}
            </text>
          ))}

          {graph.edges.map((edge, idx) => {
            const fromNode = positioned.get(edge.from);
            const toNode = positioned.get(edge.to);
            if (!fromNode || !toNode) return null;
            const isCycleEdge = cycleEdgeSet.has(`${edge.from}->${edge.to}`);
            const x1 = fromNode.x;
            const y1 = fromNode.y + fromNode.h / 2;
            const x2 = toNode.x + toNode.w;
            const y2 = toNode.y + toNode.h / 2;
            const reverse = x1 <= x2;
            const startX = reverse ? fromNode.x + fromNode.w : x1;
            const endX = reverse ? toNode.x : x2;
            const midX = (startX + endX) / 2;
            const d =
              fromNode.x === toNode.x
                ? `M ${fromNode.x + fromNode.w} ${y1} Q ${fromNode.x + fromNode.w + 26} ${(y1 + y2) / 2} ${toNode.x + toNode.w} ${y2}`
                : `M ${startX} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${endX} ${y2}`;

            return (
              <path
                key={`${edge.from}-${edge.to}-${idx}`}
                d={d}
                fill="none"
                stroke={isCycleEdge ? '#EF4444' : '#404040'}
                strokeWidth={isCycleEdge ? 1.8 : 1.3}
                strokeDasharray={isCycleEdge ? '4 3' : undefined}
                markerEnd={isCycleEdge ? 'url(#rtv-arrow-cycle)' : 'url(#rtv-arrow-clean)'}
              />
            );
          })}

          {Array.from(positioned.values()).map((node) => {
            const isActive = activeFile === node.id;
            const strokeColor = node.inCycle
              ? '#EF4444'
              : isActive
                ? '#F5F5F5'
                : node.layer === 'domain'
                  ? '#10B981'
                  : '#262626';
            const fillColor = isActive ? '#141414' : '#0A0A0A';
            return (
              <g
                key={node.id}
                onClick={() => onSelectFile?.(node.id)}
                className={onSelectFile ? 'cursor-pointer' : undefined}
              >
                <rect
                  x={node.x}
                  y={node.y}
                  width={node.w}
                  height={node.h}
                  rx={6}
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={isActive ? 1.5 : 1}
                />
                <text
                  x={node.x + 10}
                  y={node.y + 21}
                  fill={node.inCycle ? '#FCA5A5' : '#F5F5F5'}
                  fontSize="11"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {node.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
