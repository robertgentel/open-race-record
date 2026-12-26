import sys
from argparse import ArgumentParser
from pathlib import Path

from .data import parse
from .validate import validate


def main() -> int:
    parser = ArgumentParser(prog="orr")
    commands = parser.add_subparsers(dest="command", required=True)
    check = commands.add_parser("validate", help="validate one ORR document")
    check.add_argument("file", type=Path)
    check.add_argument("--consistent", action="store_true")
    verify = commands.add_parser("verify", help="check a collection directory or ZIP")
    verify.add_argument("file", type=Path)
    try:
        args = parser.parse_args()
        if args.command == "verify":
            from .collection import verify_collection

            records, report = verify_collection(args.file)
            print(f"{len(records)} records")
        else:
            report = validate(parse(args.file.read_bytes(), strict=False))
        for level, issues in (("error", report.errors), ("warning", report.warnings)):
            for issue in issues:
                print(f"{args.file} {level} {issue}", file=sys.stderr)
        if report.valid:
            print(f"{args.file} valid")
        return int(not (report.consistent if getattr(args, "consistent", False) else report.valid))
    except (OSError, ValueError, RecursionError) as exc:
        print(f"orr: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
