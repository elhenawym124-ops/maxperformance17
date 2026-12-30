"""Opens the published Android apps on an emulator and saves a screenshot of every step.

The repository is public, so this never signs in and never prints a push token.
"""
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

APPS = {
    "employee": "online.maxp.app",
    "courier": "online.maxp.courier",
    "customer": "online.maxp.customer",
    "parent": "online.maxp.parent",
    "portal": "online.maxp.portal",
}
# What to pick on the start page before using the direct button; None keeps what is already picked.
PICKS = {
    "courier": [None],
    "parent": [None],
    "customer": [None, "حسابي"],
    "portal": [None, "الشريك", "الطالب", "العميل", "الموزع"],
}
ALLOW_IDS = ("permission_allow_button", "permission_allow_foreground_only_button")
OUT = Path("emulator-report")


def adb(*args, binary=False):
    done = subprocess.run(["adb", *args], capture_output=True, timeout=120)
    return done.stdout if binary else (done.stdout + done.stderr).decode("utf8", "replace")


def shell(command):
    return adb("shell", command)


def shot(name):
    (OUT / f"{name}.png").write_bytes(adb("exec-out", "screencap", "-p", binary=True))


def screen():
    shell("rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml")
    try:
        return [n.attrib for n in ET.fromstring(adb("exec-out", "cat", "/sdcard/ui.xml", binary=True)).iter("node")]
    except ET.ParseError:
        return []


def tap(node):
    left, top, right, bottom = map(int, re.findall(r"\d+", node["bounds"]))
    shell(f"input tap {(left + right) // 2} {(top + bottom) // 2}")


def texts(nodes):
    return " | ".join(dict.fromkeys(n["text"].strip() for n in nodes if n.get("text", "").strip()))[:600]


def launch(package):
    shell(f"monkey -p {package} -c android.intent.category.LAUNCHER 1")


def foreground():
    top = re.search(r"topResumedActivity=.* (\S+/\S+)", shell("dumpsys activity activities"))
    return top[1] if top else "?"


def direct_button(nodes):
    return next((n for n in nodes if n["class"].endswith("Button") and re.search("مباشرة|بدون كود", n["text"])), None)


def pick_portal(label):
    """Taps a portal type, moving the row along when it is out of sight."""
    for _ in range(8):
        nodes = screen()
        choice = next((n for n in nodes if n["text"].strip() == label), None)
        if choice:
            left, top, right, bottom = map(int, re.findall(r"\d+", choice["bounds"]))
            # Android also reports a choice scrolled past the edge; its middle must be inside the row, about 90 px in.
            if (left + right) // 2 >= 110 and bottom > top:
                tap(choice)
                time.sleep(2)
                return True
        row = next((n for n in nodes if n["class"].endswith("RadioButton") and n["bounds"] != "[0,0][0,0]"), None)
        if row:
            top, bottom = map(int, re.findall(r"\[\d+,(\d+)\]", row["bounds"]))
            shell(f"input swipe 300 {(top + bottom) // 2} 800 {(top + bottom) // 2} 400")
        time.sleep(3)
    return False


def open_portal(app, result, name):
    button = direct_button(screen())
    if not button:
        shot(f"{app}-3-{name}")
        result[f"{name} screen"] = "no direct button"
        return
    tap(button)
    time.sleep(20)
    result[f"{name} permissions"] = allow_permissions(f"{app}-{name}")
    time.sleep(3)
    shot(f"{app}-3-{name}")
    result[f"{name} screen"] = texts(screen())


def allow_permissions(app):
    asked = []
    for _ in range(8):
        nodes = screen()
        button = next((n for n in nodes if n["resource-id"].endswith(ALLOW_IDS)), None)
        if not button:
            break
        asked.append(next((n["text"] for n in nodes if n["resource-id"].endswith("permission_message")), "?"))
        shot(f"{app}-permission-{len(asked)}")
        tap(button)
        time.sleep(3)
    return asked


def installed(package):
    info = shell(f"dumpsys package {package}")
    pick = lambda key: (re.search(rf"{key}=(.+)", info) or [None, "?"])[1].strip()
    return pick("versionName"), pick("firstInstallTime")


def check(app, package):
    result = {}
    old, new = Path(f"apks/old/{app}.apk"), Path(f"apks/{app.removesuffix('-again')}.apk")
    shell(f"pm uninstall {package}")
    if old.exists():
        adb("install", str(old))
        launch(package)
        time.sleep(20)
        allow_permissions(f"{app}-old")
        shot(f"{app}-0-old-version")
        before = installed(package)
        outcome = adb("install", "-r", str(new)).strip().splitlines()[-1]
        after = installed(package)
        result["update"] = f"{outcome}: {before[0]} -> {after[0]}, data kept: {before[1] == after[1]}"
        shell(f"pm clear {package}")
    else:
        result["install"] = adb("install", str(new)).strip().splitlines()[-1] + ": " + installed(package)[0]

    adb("logcat", "-b", "all", "-c")
    launch(package)
    time.sleep(3)
    shot(f"{app}-1-start")
    time.sleep(22)
    result["permissions asked"] = allow_permissions(app)
    shot(f"{app}-2-open")
    nodes = screen()
    result["first screen"] = texts(nodes)
    result["in front"] = foreground()
    for number, label in enumerate(PICKS.get(app, [])):
        if number:
            shell(f"pm clear {package}")
            time.sleep(5)  # Android also kills an app started while its data is being cleared
            launch(package)
            time.sleep(12)
        name = f"pick-{number}"
        if label and not pick_portal(label):
            result[f"{name} screen"] = f"{label}: not found"
            shot(f"{app}-3-{name}")
            continue
        open_portal(app, result, name)
        result[f"{name} screen"] = f"[{label or 'default'}] " + result[f"{name} screen"]
    time.sleep(10)
    prefs = shell(f"cat /data/data/{package}/shared_prefs/com.google.android.gms.appid.xml")
    result["push token received"] = "|T|" in prefs

    shell("cmd connectivity airplane-mode enable")
    shell(f"am force-stop {package}")
    launch(package)
    time.sleep(15)
    shot(f"{app}-4-offline")
    result["offline screen"] = texts(screen())
    shell("cmd connectivity airplane-mode disable")
    time.sleep(30)
    shot(f"{app}-5-back-online")
    result["back online"] = texts(screen())

    result["still running"] = bool(shell(f"pidof {package}").strip())
    system = adb("logcat", "-d", "-v", "time", "-b", "events,system")
    kept = [x for x in system.splitlines() if re.search(r"am_|wm_|ActivityTaskManager|lowmemory", x) and re.search(rf"{package}|launcher", x)]
    (OUT / f"{app}-events.txt").write_text("\n".join(kept[:400]), encoding="utf8")
    crashes = adb("logcat", "-d", "-b", "crash")
    result["crash"] = crashes[crashes.find("FATAL"):][:800] if package in crashes else "none"
    shell(f"am force-stop {package}")
    return result


def main():
    OUT.mkdir(exist_ok=True)
    adb("root")
    time.sleep(5)
    adb("wait-for-device")
    shell("settings put global hide_error_dialogs 1")  # a slow launcher must not cover the app
    webview = re.search(r"Current WebView package.*", shell("dumpsys webviewupdate"))
    lines = [f"## Android {shell('getprop ro.build.version.release').strip()}", "", webview[0] if webview else "", ""]
    failed = False
    time.sleep(60)  # the launcher still comes to the front by itself right after the first boot
    only = os.environ.get("ONLY_APPS", "").split()
    for app, package in [*APPS.items(), ("employee-again", APPS["employee"])]:
        if only and app not in only:
            continue
        lines.append(f"### {app}")
        try:
            result = check(app, package)
            failed |= result["crash"] != "none" or not result["still running"]
        except Exception as error:  # one broken app must not hide the others
            result, failed = {"error": repr(error)}, True
        lines += [f"- **{key}:** {value}" for key, value in result.items()] + [""]
        print("\n".join(lines[-len(result) - 2:]), flush=True)
    (OUT / "report.md").write_text("\n".join(lines), encoding="utf8")
    return failed


if __name__ == "__main__":
    sys.exit(main())
