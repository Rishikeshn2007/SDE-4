SDE-4 Voicebot Backend Runbook



1\. Project Overview



The SDE-4 Voicebot Backend is built using Python and FastAPI.



It supports:



\- Voicebot session management

\- Session state transitions

\- Mock gateway processing

\- Server-Sent Events (SSE)

\- Event replay using Last-Event-ID

\- Request validation and security middleware

\- Structured logging and health monitoring



2\. Requirements



\- Python 3.12 or later

\- Git

\- PowerShell (Windows) or a terminal (Linux/macOS)

\- Internet connection for installing dependencies



3\. Clone the Repository



git clone https://github.com/Rishikeshn2007/SDE-4.git

cd SDE-4



4\. Create a Virtual Environment



Navigate to the backend directory:



cd backend



Create the environment:



python -m venv .venv



Activate it on Windows PowerShell:



.\\.venv\\Scripts\\Activate.ps1



On Linux/macOS:



source .venv/bin/activate



5\. Install Dependencies



python -m pip install --upgrade pip

pip install -r requirements.txt



6\. Run the Backend in Mock Mode



From the backend directory:



python run\_mock.py



Alternatively:



python -m uvicorn app.main:app --reload



The API runs at:



http://127.0.0.1:8000



Interactive API documentation:



http://127.0.0.1:8000/docs



OpenAPI schema:



http://127.0.0.1:8000/openapi.json



7\. Run Automated Tests



From the backend directory:



python -m pytest -q



To run a specific test file:



python -m pytest tests/test\_api.py -q

python -m pytest tests/test\_week3\_integration.py -q

python -m pytest tests/test\_week4\_concurrency.py -q



8\. Environment Configuration



The backend supports configuration through environment variables, including:



\- APP\_ENV

\- MOCK\_MODE

\- SESSION\_TTL\_MINUTES

\- MAX\_EVENT\_PAYLOAD\_SIZE

\- RATE\_LIMIT\_REQUESTS

\- RATE\_LIMIT\_WINDOW

\- LOCAL\_AUTH\_TOKEN



The mock launcher enables mock mode automatically.



9\. Important API Endpoints



Method| Endpoint| Purpose

GET| /| Backend information

GET| /health| Service health

GET| /ready| Readiness check

POST| /sessions| Create session

GET| /sessions/{session\_id}| Retrieve session

PATCH| /sessions/{session\_id}/state| Update session state

POST| /sessions/{session\_id}/stop| Stop session

POST| /sessions/{session\_id}/process| Process voicebot input

GET| /sessions/{session\_id}/events| Stream and replay events



10\. Troubleshooting



\- If dependencies are missing, run "pip install -r requirements.txt".

\- If port 8000 is already in use, stop the other server process or use another port.

\- If PowerShell blocks environment activation, review the local execution policy.

\- If tests fail, confirm the virtual environment is activated and dependencies are installed.



11\. Current Storage and Authentication Notes



The current implementation uses in-memory session and event storage.



Local authentication uses the configured X-Local-Auth token. JWT-based user authentication and persistent database integration are not currently implemented.



12\. Test Verification



Run the complete test suite using:



python -m pytest -q



A successful run should report all tests passing.
