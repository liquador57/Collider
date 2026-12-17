@echo off
rem Collider on/off switch. Double-click this to turn Collider on, double-click
rem again to turn it off. It just runs toggle.mjs with Node - no PowerShell,
rem no hidden windows, nothing added to Windows startup.
title Collider
node "%~dp0toggle.mjs"
