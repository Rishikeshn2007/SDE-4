# Backend Runbook

The complete setup, installation, configuration, execution, API, testing, and troubleshooting instructions are maintained in the main project runbook.

See [SDE-4 Voicebot Backend Runbook](../RUNBOOK.md).

## Quick Start

From the backend directory:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
python -m pytest -q
python -m uvicorn app.main:app
```

Open http://127.0.0.1:8000/docs to view the API documentation.
