import json
import re
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
FIRMWARE_PATH = REPO_ROOT / "firmware" / "smart_door" / "smart_door.ino"
SECRETS_EXAMPLE_PATH = REPO_ROOT / "firmware" / "smart_door" / "secrets.example.h"
DIAGRAM_PATH = REPO_ROOT / "simulation" / "diagram.json"


class SmartDoorFirmwareModel:
    """Faithful deterministic model of firmware/smart_door/smart_door.ino."""

    def __init__(self) -> None:
        self.now_ms = 0
        self.current_pos = 0
        self.target_pos = 0
        self.bolt_pos = 90
        self.is_paused = False
        self.notification_sent = False
        self.is_locked = True
        self.is_manual_mode = True
        self.last_btn1_high = True
        self.last_btn2_high = True
        self.is_waiting_for_magnet = False
        self.closing_start_ms = 0
        self.current_message = ""
        self.current_color = ""
        self.echo_duration_us = 2000  # ~34 cm default clear path
        self.magnet_low = True
        self.events: list[tuple[str, str]] = []
        self.delays_ms: list[int] = []

    @staticmethod
    def compute_distance_cm(duration_us: int) -> int:
        if duration_us == 0:
            return 999
        return max(1, int(duration_us * 0.034 / 2))

    def setup(self, magnet_present: bool) -> None:
        self.magnet_low = magnet_present
        self.bolt_pos = 0
        self.delays_ms.append(1000)
        self.now_ms += 1000
        if self.magnet_low:
            self.current_pos = 0
            self.target_pos = 0
            self.delays_ms.append(500)
            self.now_ms += 500
            self.bolt_pos = 90
            self.is_locked = True
        else:
            self.current_pos = 90
            self.target_pos = 90
            self.is_locked = False
        self.is_manual_mode = True

    def update_status(self, msg: str, color_hex: str) -> None:
        if self.current_message != msg or self.current_color != color_hex:
            self.current_message = msg
            self.current_color = color_hex

    def check_physical_buttons(self, btn1_high: bool = True, btn2_high: bool = True) -> None:
        if not self.is_manual_mode:
            self.last_btn1_high = btn1_high
            self.last_btn2_high = btn2_high
            return
        if (not btn1_high and self.last_btn1_high) or (not btn2_high and self.last_btn2_high):
            if self.is_waiting_for_magnet:
                self.is_waiting_for_magnet = False
                self.target_pos = 90
                self.is_paused = False
                self.update_status("Locking aborted! Reopening door...", "#FFA500")
            elif self.current_pos == 0 and self.target_pos == 0:
                self.target_pos = 90
                self.is_paused = False
            elif self.current_pos == 90 and self.target_pos == 90:
                self.target_pos = 0
                self.is_paused = False
            elif not self.is_paused:
                self.is_paused = True
                self.update_status("Paused manually via physical button", "#0000FF")
            else:
                self.target_pos = 0 if self.target_pos == 90 else 90
                self.is_paused = False
        self.last_btn1_high = btn1_high
        self.last_btn2_high = btn2_high

    def blynk_v0(self, value: int) -> None:
        if self.is_manual_mode:
            return
        if value == 1:
            if self.is_waiting_for_magnet:
                self.is_waiting_for_magnet = False
                self.update_status("Locking aborted! Reopening door...", "#FFA500")
            self.target_pos = 90
            self.is_paused = False

    def blynk_v1(self, value: int) -> None:
        if self.is_manual_mode:
            return
        if value == 1:
            self.target_pos = 0
            self.is_paused = False

    def blynk_v2(self, value: int) -> None:
        if self.is_manual_mode:
            return
        if value == 1:
            self.is_paused = not self.is_paused

    def blynk_v6(self, selection: int) -> None:
        if selection == 1:
            self.is_manual_mode = False
            self.update_status("AUTO MODE ENABLED", "#00FFFF")
        elif selection == 2:
            self.is_manual_mode = True
            self.update_status("MANUAL MODE ENABLED", "#800080")

    def move_door_tick(self, advance_ms: int = 40) -> None:
        self.now_ms += advance_ms
        distance = self.compute_distance_cm(self.echo_duration_us)

        if self.is_paused:
            if self.current_message != "Paused manually via physical button":
                self.update_status("Door halted (Paused)", "#0000FF")
            return

        if self.is_waiting_for_magnet:
            if self.magnet_low:
                self.update_status("Frame contact confirmed! Engaging deadbolt...", "#FFFF00")
                self.delays_ms.append(500)
                self.now_ms += 500
                self.bolt_pos = 90
                self.is_locked = True
                self.is_waiting_for_magnet = False
                self.update_status("Door closed and secured", "#FF0000")
                self.notification_sent = False
            elif self.now_ms - self.closing_start_ms > 5000:
                self.update_status("ERROR: Door misaligned with frame!", "#0000FF")
                if not self.notification_sent:
                    self.events.append(("detectare_magnet", "Alert: Magnet not detected! Door remained ajar."))
                    self.notification_sent = True
            return

        if self.current_pos != self.target_pos:
            if self.current_pos > 30 and 0 < distance < 5:
                self.update_status(f"Obstacle in front of door! Distance: {distance}cm", "#0000FF")
                if not self.notification_sent:
                    self.events.append(("obstacol_detectat", "Alert: Door path is obstructed!"))
                    self.notification_sent = True
                return

            self.notification_sent = False

            if self.current_pos < self.target_pos:
                if self.is_locked:
                    self.update_status("Retracting deadbolt...", "#FFFF00")
                    self.bolt_pos = 0
                    self.delays_ms.append(800)
                    self.now_ms += 800
                    self.is_locked = False
                self.current_pos = min(self.target_pos, self.current_pos + 2)
                self.update_status(f"Door opening ({self.current_pos}*)", "#FFA500")
            else:
                if self.is_locked:
                    self.bolt_pos = 0
                    self.is_locked = False
                self.current_pos = max(self.target_pos, self.current_pos - 2)
                self.update_status(f"Door closing ({self.current_pos}*)", "#FFA500")
        else:
            if self.current_pos == 90 and self.current_message != "Door fully open":
                self.update_status("Door fully open", "#00FF00")
            elif self.current_pos == 0 and not self.is_locked and not self.is_waiting_for_magnet:
                self.update_status("Door at frame. Awaiting magnetic confirmation...", "#FFFF00")
                self.is_waiting_for_magnet = True
                self.closing_start_ms = self.now_ms


class TestSmartDoorFSM(unittest.TestCase):
    def test_boot_locked_when_magnet_present(self) -> None:
        m = SmartDoorFirmwareModel()
        m.setup(magnet_present=True)
        self.assertTrue(m.is_locked)
        self.assertEqual(m.current_pos, 0)
        self.assertEqual(m.target_pos, 0)
        self.assertEqual(m.bolt_pos, 90)
        self.assertTrue(m.is_manual_mode)

    def test_boot_safe_open_when_magnet_absent(self) -> None:
        m = SmartDoorFirmwareModel()
        m.setup(magnet_present=False)
        self.assertFalse(m.is_locked)
        self.assertEqual(m.current_pos, 90)
        self.assertEqual(m.target_pos, 90)
        self.assertEqual(m.bolt_pos, 0)

    def test_bolt_retracts_with_delay_before_door_opens(self) -> None:
        m = SmartDoorFirmwareModel()
        m.setup(magnet_present=True)
        m.blynk_v6(1)  # Auto Mode
        m.blynk_v0(1)
        m.move_door_tick()
        self.assertEqual(m.bolt_pos, 0)
        self.assertFalse(m.is_locked)
        self.assertIn(800, m.delays_ms)
        self.assertEqual(m.current_pos, 2)

    def test_ultrasonic_timeout_maps_to_999cm_safe_sentinel(self) -> None:
        self.assertEqual(SmartDoorFirmwareModel.compute_distance_cm(0), 999)
        m = SmartDoorFirmwareModel()
        m.setup(magnet_present=False)
        m.current_pos = 40
        m.target_pos = 90
        m.echo_duration_us = 0  # sensor timeout (out of range)
        m.move_door_tick()
        self.assertEqual(m.current_pos, 42)
        self.assertEqual(m.events, [])

    def test_ultrasonic_blind_zone_below_30_deg_allows_motion(self) -> None:
        m = SmartDoorFirmwareModel()
        m.setup(magnet_present=True)
        m.blynk_v6(1)
        m.echo_duration_us = 180  # ~3 cm obstacle
        m.blynk_v0(1)
        for _ in range(15):  # climbs to 30 deg inside blind zone
            m.move_door_tick()
        self.assertEqual(m.current_pos, 30)
        self.assertEqual(m.events, [])

        # Past 30 deg (at 32 deg), next tick triggers E-Stop and fires event once
        m.move_door_tick()
        self.assertEqual(m.current_pos, 32)
        m.move_door_tick()
        self.assertEqual(m.current_pos, 32)
        m.move_door_tick()
        self.assertEqual(m.current_pos, 32)
        self.assertEqual(len(m.events), 1)
        self.assertEqual(m.events[0][0], "obstacol_detectat")

    def test_closed_loop_reed_locks_deadbolt_after_settle(self) -> None:
        m = SmartDoorFirmwareModel()
        m.setup(magnet_present=False)
        m.blynk_v6(1)
        m.blynk_v1(1)
        for _ in range(45):  # 90 -> 0 deg
            m.move_door_tick()
        self.assertEqual(m.current_pos, 0)
        self.assertFalse(m.is_locked)
        # End-of-travel enters wait state
        m.move_door_tick()
        self.assertTrue(m.is_waiting_for_magnet)
        # Reed detects frame magnet
        m.magnet_low = True
        m.move_door_tick()
        self.assertTrue(m.is_locked)
        self.assertEqual(m.bolt_pos, 90)
        self.assertFalse(m.is_waiting_for_magnet)
        self.assertEqual(m.current_color, "#FF0000")

    def test_reed_5s_watchdog_aborts_lock_and_alerts_once(self) -> None:
        m = SmartDoorFirmwareModel()
        m.setup(magnet_present=False)
        m.current_pos = 0
        m.target_pos = 0
        m.is_locked = False
        m.magnet_low = False
        m.move_door_tick()
        self.assertTrue(m.is_waiting_for_magnet)
        for _ in range(135):  # > 5000 ms
            m.move_door_tick()
        self.assertFalse(m.is_locked)
        self.assertEqual(m.bolt_pos, 0)
        self.assertEqual(m.current_color, "#0000FF")
        self.assertEqual(len(m.events), 1)
        self.assertEqual(m.events[0][0], "detectare_magnet")

    def test_auto_manual_authority_isolation(self) -> None:
        m = SmartDoorFirmwareModel()
        m.setup(magnet_present=True)
        # Manual mode rejects Blynk commands
        m.blynk_v0(1)
        self.assertEqual(m.target_pos, 0)
        # Auto mode rejects physical buttons
        m.blynk_v6(1)
        m.check_physical_buttons(btn1_high=False)
        m.check_physical_buttons(btn1_high=True)
        self.assertEqual(m.target_pos, 0)

    def test_manual_single_button_cycle_and_abort_wait(self) -> None:
        m = SmartDoorFirmwareModel()
        m.setup(magnet_present=True)

        # Press 1: closed -> opening
        m.check_physical_buttons(btn1_high=False)
        m.check_physical_buttons(btn1_high=True)
        self.assertEqual(m.target_pos, 90)
        m.move_door_tick()
        m.move_door_tick()
        self.assertEqual(m.current_pos, 4)

        # Press 2 (ext button): moving -> pause
        m.check_physical_buttons(btn2_high=False)
        m.check_physical_buttons(btn2_high=True)
        self.assertTrue(m.is_paused)
        self.assertEqual(m.current_color, "#0000FF")

        # Press 3: paused -> reverse toward 0
        m.check_physical_buttons(btn1_high=False)
        m.check_physical_buttons(btn1_high=True)
        self.assertFalse(m.is_paused)
        self.assertEqual(m.target_pos, 0)

        # Drive to 0 without magnet, enter wait, abort via physical button
        m.magnet_low = False
        for _ in range(5):
            m.move_door_tick()
        self.assertEqual(m.current_pos, 0)
        self.assertTrue(m.is_waiting_for_magnet)

        m.check_physical_buttons(btn2_high=False)
        m.check_physical_buttons(btn2_high=True)
        self.assertFalse(m.is_waiting_for_magnet)
        self.assertEqual(m.target_pos, 90)

    def test_auto_mode_v0_aborts_reed_wait_deadlock(self) -> None:
        m = SmartDoorFirmwareModel()
        m.setup(magnet_present=False)
        m.blynk_v6(1)  # Auto Mode
        m.current_pos = 0
        m.target_pos = 0
        m.is_locked = False
        m.magnet_low = False
        m.move_door_tick()
        self.assertTrue(m.is_waiting_for_magnet)

        for _ in range(135):  # > 5000 ms watchdog fires
            m.move_door_tick()
        self.assertEqual(len(m.events), 1)
        self.assertEqual(m.events[0][0], "detectare_magnet")

        # Cloud V0=1 must abort Reed wait and reopen door instead of deadlocking
        m.blynk_v0(1)
        self.assertFalse(m.is_waiting_for_magnet)
        self.assertEqual(m.target_pos, 90)
        m.move_door_tick()
        self.assertGreater(m.current_pos, 0)

    def test_ultrasonic_sub_1cm_echo_still_triggers_estop(self) -> None:
        self.assertEqual(SmartDoorFirmwareModel.compute_distance_cm(30), 1)
        m = SmartDoorFirmwareModel()
        m.setup(magnet_present=False)
        m.current_pos = 40
        m.target_pos = 90
        m.echo_duration_us = 30  # < 1 cm non-zero echo
        m.move_door_tick()
        self.assertEqual(m.current_pos, 40)
        self.assertEqual(len(m.events), 1)
        self.assertEqual(m.events[0][0], "obstacol_detectat")


class TestStaticHygieneAndSimulation(unittest.TestCase):
    def test_firmware_includes_secrets_before_blynk_and_has_no_secrets(self) -> None:
        src = FIRMWARE_PATH.read_text(encoding="utf-8")
        inc_secrets = src.find('#include "secrets.h"')
        inc_blynk = src.find("#include <BlynkSimpleEsp32_SSL.h>")
        self.assertGreaterEqual(inc_secrets, 0)
        self.assertGreater(inc_blynk, inc_secrets)
        self.assertIn("Blynk.config(", src)
        self.assertNotIn("Blynk.begin(", src)
        self.assertIn("usaServo.attach(SERVO_PIN, 500, 2500);", src)
        self.assertIn("servoZavor.attach(ZAVOR_PIN, 500, 2500);", src)

        example = SECRETS_EXAMPLE_PATH.read_text(encoding="utf-8")
        self.assertIn("YOUR_BLYNK_AUTH_TOKEN", example)
        self.assertIn("YOUR_WIFI_SSID", example)

        # Ensure no concrete tokens, Wi-Fi passwords, or personal emails exist anywhere
        self.assertIsNone(
            re.search(r'BLYNK_AUTH_TOKEN\s+"(?!YOUR_)[A-Za-z0-9_-]{12,}"', src + "\n" + example)
        )
        self.assertIsNone(
            re.search(r'WIFI_PASS\[\]\s*=\s*"(?!YOUR_)[^"]+"', src + "\n" + example)
        )
        readme = (REPO_ROOT / "README.md").read_text(encoding="utf-8")
        for doc_text in (src, example, readme):
            self.assertNotRegex(doc_text, r"[A-Za-z0-9._%+-]+@(?:gmail|yahoo|outlook|hotmail)\.[A-Za-z]{2,}")

    def test_wokwi_diagram_schema_and_gpios(self) -> None:
        data = json.loads(DIAGRAM_PATH.read_text(encoding="utf-8"))
        self.assertEqual(data["version"], 1)
        part_ids = {p["id"] for p in data["parts"]}
        for required in ("esp", "servo_door", "servo_bolt", "ultrasonic", "reed_switch", "btn_interior", "btn_exterior"):
            self.assertIn(required, part_ids)
        joined = json.dumps(data["connections"])
        for gpio in ("esp:18", "esp:19", "esp:25", "esp:26", "esp:27", "esp:32", "esp:33"):
            self.assertIn(gpio, joined)


if __name__ == "__main__":
    unittest.main()
