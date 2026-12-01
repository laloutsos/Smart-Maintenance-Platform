## Run SmartMaintain locally

Run the following commands in PowerShell from the project root.

### Backend and database

Open Docker Desktop, then run:

```powershell
docker compose up -d --wait db
cd backend
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

### Frontend

Open a second terminal at the project root and run:

```powershell
cd frontend
npm run dev
```

Open [the dashboard](http://localhost:5173). To preview the layout or edit CSS, you only need the frontend. The backend and database are required to load dashboard data.