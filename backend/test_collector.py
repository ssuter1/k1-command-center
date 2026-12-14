import asyncio
import logging

from app.collector import collector

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s"
)


async def main():
    task = asyncio.create_task(collector.run())

    try:
        for _ in range(20):
            await asyncio.sleep(1)

            health = collector.health()

            if collector.latest is None:
                print("Waiting for telemetry...", flush=True)
                continue

            s = collector.latest["status"]

            nozzle = s.get("extruder", {})
            bed = s.get("heater_bed", {})
            chamber = s.get(
                "temperature_sensor chamber_temp", {}
            )
            cfs = s.get("box", {}).get("T1", {})
            job = s.get("print_stats", {})
            progress = s.get("display_status", {}).get(
                "progress", 0
            )

            print(
                f"Sample={health['samples_received']:04d} | "
                f"Connected={health['connected']} | "
                f"Stale={health['stale']} | "
                f"State={job.get('state')} | "
                f"Progress={progress * 100:.1f}% | "
                f"Nozzle={nozzle.get('temperature')}C | "
                f"Bed={bed.get('temperature')}C | "
                f"Chamber={chamber.get('temperature')}C | "
                f"CFS={cfs.get('temperature')}C / "
                f"{cfs.get('dry_and_humidity')}% RH",
                flush=True,
            )

    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)

    print("\n========== COLLECTOR SUMMARY ==========")
    print(collector.health())


if __name__ == "__main__":
    asyncio.run(main())
