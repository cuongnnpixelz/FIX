"""Send UTF-8 + LF; speech is generated entirely on the S3."""
import argparse
import sys
import time


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="Gui van ban va xem log Ngoc Huyen tren S3")
    parser.add_argument("--port", required=True)
    parser.add_argument("--text", default="/TEST")
    parser.add_argument("--timeout", type=float, default=600)
    args = parser.parse_args()
    try:
        import serial
    except ImportError:
        print("Thieu pyserial. Chay: python -m pip install pyserial")
        return 1
    if "\r" in args.text or "\n" in args.text or len(args.text.encode("utf-8")) > 1024:
        parser.error("Gui mot dong, toi da 1024 byte UTF-8.")
    connection = serial.Serial(port=None, baudrate=115200, timeout=0.1, write_timeout=3)
    connection.dtr = False
    connection.rts = False
    connection.port = args.port
    try:
        connection.open()
        print(f"Da mo {args.port}, 115200 baud. Cho bo san sang...")
        started = time.monotonic()
        while time.monotonic() - started < 3:
            data = connection.read(4096)
            if data:
                print(data.decode("utf-8", errors="replace"), end="", flush=True)
        connection.write(args.text.encode("utf-8") + b"\n")
        connection.flush()
        print(f"\nDA GUI UTF-8 + NEWLINE: {args.text}", flush=True)
        started = time.monotonic()
        received = False
        pending = b""
        while time.monotonic() - started < args.timeout:
            data = connection.read(4096)
            if data:
                received = True
                pending += data
                while b"\n" in pending:
                    line, pending = pending.split(b"\n", 1)
                    print(line.decode("utf-8", errors="replace"), flush=True)
                    if b"DOC XONG" in line or (args.text == "/INFO" and b"Flash=" in line):
                        return 0
                    if any(marker in line for marker in (b"KHONG DOC:", b"PHAT LOI.", b"CHUA SAN SANG", b"Can it nhat")):
                        return 1
            if not received and time.monotonic() - started >= 30:
                print("KHONG CO PHAN HOI sau 30 giay. Kiem tra COM, cong USB/UART; bam RESET roi thu lai.")
                return 1
        print("Het thoi gian cho; chua xac nhan DOC XONG. Giu lai log de kiem tra.")
        return 1
    except serial.SerialException as exc:
        print(f"LOI SERIAL: {exc}\nDong Serial Monitor/Python khac dang dung cong; kiem tra COM.")
        return 1
    except KeyboardInterrupt:
        print("Da dong theo doi. S3 co the van dang tao giong.")
        return 130
    finally:
        connection.close()


if __name__ == "__main__":
    raise SystemExit(main())
