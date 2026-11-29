# Start GapFinder AI (API Server + React App together)
# For the UI-only demo, run `npm run dev` and choose "Continue as demo student";
# that path needs no Python or .env file. This script starts the full stack.
$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)

# Find Python executable (prefer local venv, then the py launcher, then PATH)
$VenvPython = Join-Path $RootDir "venv\Scripts\python.exe"
if (Test-Path $VenvPython) {
    $PythonExe = $VenvPython
    $PythonArgs = @("api/app.py")
} elseif (Get-Command py -ErrorAction SilentlyContinue) {
    $PythonExe = "py"
    $PythonArgs = @("-3", "api/app.py")
} elseif (Get-Command python3 -ErrorAction SilentlyContinue) {
    $PythonExe = "python3"
    $PythonArgs = @("api/app.py")
} elseif (Get-Command python -ErrorAction SilentlyContinue) {
    $PythonExe = "python"
    $PythonArgs = @("api/app.py")
} else {
    Write-Error "Python not found. Install Python 3.10+ or create venv first."
    exit 1
}

# Warn if .env is missing
$EnvFile = Join-Path $RootDir ".env"
if (-not (Test-Path $EnvFile)) {
    Write-Host "WARNING: .env not found. Copy .env.example to .env and set GEMINI_API_KEY for live AI features." -ForegroundColor Yellow
    Write-Host "Tip: the UI-only demo needs no .env; run 'npm run dev' and choose Continue as demo student." -ForegroundColor DarkGray
}

Write-Host "Starting GapFinder AI API Server (http://localhost:5000)..." -ForegroundColor Cyan
$BackendProcess = Start-Process -FilePath $PythonExe -ArgumentList $PythonArgs -WorkingDirectory $RootDir -PassThru -NoNewWindow

Write-Host "Starting GapFinder AI Web App (http://localhost:5173)..." -ForegroundColor Green
try {
    Set-Location $RootDir
    if (-not (Test-Path (Join-Path $RootDir "node_modules"))) {
        Write-Host "Installing Node dependencies (first run only)..." -ForegroundColor Yellow
        npm ci
    }
    npm run dev
}
finally {
    if ($BackendProcess -and -not $BackendProcess.HasExited) {
        Write-Host "`nStopping API Server..." -ForegroundColor Yellow
        Stop-Process -Id $BackendProcess.Id -Force -ErrorAction SilentlyContinue
    }
}
