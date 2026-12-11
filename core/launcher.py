import os
import socket
import subprocess
from pathlib import Path

PROCESS_NAME = "Discord.exe"


def update_exe():
    path = Path(os.environ.get("LOCALAPPDATA", "")) / "Discord" / "Update.exe"
    return path if path.exists() else None


def port_open(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.5)
        return sock.connect_ex(("127.0.0.1", port)) == 0


def discord_running():
    result = subprocess.run(["tasklist", "/FI", "IMAGENAME eq " + PROCESS_NAME, "/NH"], capture_output=True, text=True)
    return PROCESS_NAME.lower() in result.stdout.lower()


def stop_discord():
    subprocess.run(["taskkill", "/F", "/IM", PROCESS_NAME], capture_output=True)


def start_discord(port):
    updater = update_exe()
    if updater is None:
        return False
    subprocess.Popen([str(updater), "--processStart", PROCESS_NAME, "--process-start-args", "--remote-debugging-port=%d" % port])
    return True
