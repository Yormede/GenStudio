' Lance le serveur GenStudio sans fenetre (la fermer arretait le serveur).
CreateObject("WScript.Shell").Run "cmd.exe /c C:\GenStudio\tools\run_server.cmd", 0, True
