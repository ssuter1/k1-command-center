import socket
import json
import time

SOCKET = "/tmp/klippy_uds"
INTERVAL = 1.0

WANTED = [
    "print_stats",
    "virtual_sdcard",
    "display_status",
    "extruder",
    "heater_bed",
    "motion_report",
    "toolhead",
    "gcode_move",
    "box",
    "system_stats",
    "webhooks",
    "fan",
    "fan_feedback",
    "temperature_sensor chamber_temp",
    "temperature_sensor mcu_temp",
    "temperature_fan chamber_fan",
    "heater_fan hotend_fan",
    "output_pin fan0",
    "output_pin fan1",
    "output_pin fan2",
    "filament_switch_sensor filament_sensor",
    "filament_switch_sensor filament_sensor_2",
    "mcu",
    "mcu nozzle_mcu",
    "mcu leveling_mcu",
    "mcu rpi"
]

s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
s.settimeout(10)
s.connect(SOCKET)

buffer = b""
request_id = 0

def query(method, params):
    global buffer, request_id
    request_id += 1

    request = {
        "id": request_id,
        "method": method,
        "params": params
    }

    s.sendall(json.dumps(request).encode() + b"\x03")

    while True:
        while b"\x03" not in buffer:
            chunk = s.recv(65536)
            if not chunk:
                raise RuntimeError("Klipper socket closed")
            buffer += chunk

        frame, buffer = buffer.split(b"\x03", 1)
        response = json.loads(frame)

        if response.get("id") != request_id:
            continue

        if "error" in response:
            raise RuntimeError(str(response["error"]))

        return response["result"]

try:
    available = query("objects/list", {})["objects"]

    selected = {
        name: None for name in WANTED
        if name in available
    }

    while True:
        started = time.monotonic()

        result = query(
            "objects/query",
            {"objects": selected}
        )

        print(json.dumps({
            "timestamp": time.time(),
            "eventtime": result["eventtime"],
            "status": result["status"]
        }, separators=(",", ":")), flush=True)

        elapsed = time.monotonic() - started
        time.sleep(max(0, INTERVAL - elapsed))

finally:
    s.close()
