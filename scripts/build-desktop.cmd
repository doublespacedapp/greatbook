@echo off
rem Builds the desktop app on Windows.
rem
rem The Rust compiler links with Microsoft's linker, which is not on the PATH until
rem Visual Studio's environment script has run. This loads it and then hands the rest
rem of the arguments to the Tauri CLI, so a desktop build is one command:
rem
rem   scripts\build-desktop.cmd build
rem   scripts\build-desktop.cmd dev
rem
rem Needs "Desktop development with C++" from the Visual Studio Installer, which is
rem what brings both the linker and the Windows SDK the linker reads its libraries
rem from. Continuous integration uses the GitHub runners instead, which carry both.

setlocal
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
if not exist "%VSWHERE%" (
  echo Visual Studio was not found. Install "Desktop development with C++" from the Visual Studio Installer.
  exit /b 1
)

for /f "usebackq tokens=*" %%i in (`"%VSWHERE%" -latest -products * -property installationPath`) do set "VSPATH=%%i"
if not defined VSPATH (
  echo No Visual Studio installation was reported by vswhere.
  exit /b 1
)

if not exist "%VSPATH%\VC\Auxiliary\Build\vcvars64.bat" (
  echo The C++ build tools are missing. Add "Desktop development with C++" in the Visual Studio Installer.
  exit /b 1
)

call "%VSPATH%\VC\Auxiliary\Build\vcvars64.bat" >nul
set "PATH=%USERPROFILE%\.cargo\bin;%LOCALAPPDATA%\pnpm;%PATH%"

pnpm exec tauri %*
