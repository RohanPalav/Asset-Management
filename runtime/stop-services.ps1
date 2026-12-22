# Stops only the Java services started by start-services.ps1 (by recorded PID).
Get-ChildItem 'D:\SAAVI\Asset Management\logs\*.pid' | % { $id=[int](Get-Content $_); $n=$_.BaseName; if(Get-Process -Id $id -ErrorAction SilentlyContinue){ Stop-Process -Id $id -Force; "stopped $n ($id)" }; Remove-Item $_ }
