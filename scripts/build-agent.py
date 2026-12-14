#!/usr/bin/env python3

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent

agent = (ROOT / "backend/printer_agent.py").read_text()
metadata = (ROOT / "backend/printer_metadata.py").read_text()

needle = '"status": result["status"]'

if agent.count(needle) != 1:
    sys.exit("Unexpected printer agent format")

agent = agent.replace(
    needle,
    needle + """,
            "firmware": FIRMWARE,
            "print_metadata": print_metadata(
                result["status"].get(
                    "print_stats", {}
                ).get("filename")
            )"""
)

source = metadata + "\n\n" + agent

compile(source, "printer_agent.py", "exec")
sys.stdout.write(source)
