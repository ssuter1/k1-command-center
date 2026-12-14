import os
import re
import json
import base64
import platform

GCODE_DIR = "/usr/data/printer_data/gcodes"

CONFIG_DIR = "/usr/data/creality/userdata/config"

_cached_key = None
_cached_metadata = {}


def read_json(path):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def firmware_info():
    system = read_json(
        os.path.join(CONFIG_DIR, "system_version.json")
    )

    camera = read_json(
        os.path.join(CONFIG_DIR, "cam_version.json")
    ).get("main_cam", {})

    os_name = None

    try:
        with open("/etc/os-release") as f:
            for line in f:
                if line.startswith("PRETTY_NAME="):
                    os_name = line.strip().split(
                        "=", 1
                    )[1].strip('"')
    except OSError:
        pass

    return {
        "creality": system.get("sys_version"),
        "hardware": system.get("hw_version"),
        "camera": camera.get("cur_version"),
        "camera_vendor": camera.get("manufactory"),
        "os": os_name,
        "kernel": platform.release(),
    }


FIRMWARE = firmware_info()


def parse_duration(text):
    matches = re.findall(r"(\d+)\s*([dhms])", text)

    if not matches:
        return None

    factors = {
        "d": 86400,
        "h": 3600,
        "m": 60,
        "s": 1,
    }

    return sum(
        int(value) * factors[unit]
        for value, unit in matches
    )


def print_metadata(filename):
    global _cached_key, _cached_metadata

    if not filename:
        return {}

    root = os.path.realpath(GCODE_DIR)
    path = os.path.realpath(
        os.path.join(root, os.path.basename(filename))
    )

    if not path.startswith(root + os.sep):
        return {}

    try:
        stat = os.stat(path)
    except OSError:
        return {}

    key = (path, stat.st_mtime, stat.st_size)

    if key == _cached_key:
        return _cached_metadata

    result = {
        "filename": filename,
        "estimated_seconds": None,
        "thumbnail": None,
    }

    try:
        with open(path, "rb") as f:
            header = f.read(512 * 1024)

            f.seek(max(0, stat.st_size - 256 * 1024))
            tail = f.read(256 * 1024)

        text = (header + b"\n" + tail).decode(
            "utf-8", errors="replace"
        )

        estimate = re.search(
            r"estimated printing time"
            r"(?:\s*\(normal mode\))?\s*=\s*([^\r\n]+)",
            text,
            re.IGNORECASE
        )

        if estimate:
            result["estimated_seconds"] = parse_duration(
                estimate.group(1)
            )

        thumbnails = []

        pattern = (
            r";\s*thumbnail begin\s+"
            r"(\d+)x(\d+)\s+\d+\s*\r?\n"
            r"(.*?)"
            r";\s*thumbnail end"
        )

        for match in re.finditer(
            pattern, text, re.DOTALL
        ):
            width = int(match.group(1))
            height = int(match.group(2))

            encoded = "".join(
                line.strip().lstrip(";").strip()
                for line in match.group(3).splitlines()
            )

            if len(encoded) > 200000:
                continue

            try:
                decoded = base64.b64decode(
                    encoded, validate=True
                )
            except ValueError:
                continue

            if decoded.startswith(b"\x89PNG\r\n\x1a\n"):
                mime = "image/png"
            elif decoded.startswith(b"\xff\xd8\xff"):
                mime = "image/jpeg"
            else:
                continue

            thumbnails.append((
                width * height,
                {
                    "width": width,
                    "height": height,
                    "mime": mime,
                    "base64": encoded,
                }
            ))

        if thumbnails:
            result["thumbnail"] = max(
                thumbnails, key=lambda item: item[0]
            )[1]

    except OSError:
        return {}

    _cached_key = key
    _cached_metadata = result

    return result
