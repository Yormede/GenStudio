' Lance l'icone GenStudio sans fenetre visible.
CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File ""C:\GenStudio\tools\tray.ps1""", 0, False
