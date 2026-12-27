## Optional CPU analysis for CineStudio V4

The default path uses FFmpeg and the configured Whisper HTTP service when the input has no transcript.
For optional local detection and transcription, build a Python 3.11 virtual environment on the same
platform as the server and run:

```sh
python3 -m venv /opt/cine
/opt/cine/bin/pip install -r sourceAnalyzer.requirements.txt
```

Include the interpreter and script in the server container or mount them read-only at compatible paths.
Configure the following environment variables for the server process:

* `CINESTUDIO_V4_PYTHON=/opt/cine/bin/python`
* `CINESTUDIO_V4_ANALYZER=/opt/cine/sourceAnalyzer.py`
* `CINESTUDIO_V4_WHISPER_MODEL=/opt/models/faster-whisper-small` (optional preinstalled CTranslate2 multilingual model directory)

A subprocess receives only a local media path, language and, when there is no SRT, the local model directory.
No model download runs during a job. VOSE requires a translated SRT. Disable the optional path by
unsetting the interpreter variable. Timeouts and invalid results fall back to FFmpeg and the normal
transcription path. Scope the shared analysis cache to the project owner and remove expired entries after 30 days.
