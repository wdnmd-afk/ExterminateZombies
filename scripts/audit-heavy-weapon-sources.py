import argparse
import hashlib
import io
import json
import platform
import shutil
from pathlib import Path

import PIL
from PIL import Image

import process_weapon_side_assets as pipeline


ROOT = Path(__file__).resolve().parents[1]


def fingerprint(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify_sources(source_dir, specs):
    original_resolver = pipeline.candidate_path
    pipeline.candidate_path = lambda spec, version: source_dir / f"{spec['candidateSlug']}-icon-{version}.png"
    results = []
    try:
        for weapon_id, spec in specs["weapons"].items():
            source = pipeline.candidate_path(spec, "v01")
            target = ROOT / "src/assets/processed/weapons" / spec["outputName"]
            before = target.read_bytes()
            icon = pipeline.build_icon(weapon_id, spec, specs["shared"], "v01")
            buffer = io.BytesIO()
            icon.save(buffer, format="PNG")
            with Image.open(source) as original:
                source_size = list(original.size)
            results.append({
                "weapon": weapon_id,
                "source": source.relative_to(ROOT).as_posix(),
                "sourceBytes": source.stat().st_size,
                "sourceSize": source_size,
                "sourceSha256": fingerprint(source),
                "product": target.relative_to(ROOT).as_posix(),
                "productBytes": len(before),
                "productSha256": hashlib.sha256(before).hexdigest(),
                "reproducedSha256": hashlib.sha256(buffer.getvalue()).hexdigest(),
                "byteIdentical": buffer.getvalue() == before,
                "runtimeUnchanged": target.read_bytes() == before,
            })
    finally:
        pipeline.candidate_path = original_resolver
    return results


def main():
    parser = argparse.ArgumentParser(description="只读复现三张重火力侧视图；匹配后可原样归档，不覆盖运行时成品")
    parser.add_argument("--source-dir", default="TmpGenerate")
    parser.add_argument("--report", required=True)
    parser.add_argument("--archive-dir")
    args = parser.parse_args()
    report_path = (ROOT / args.report).resolve()
    source_dir = (ROOT / args.source_dir).resolve()
    if report_path.exists():
        raise SystemExit("报告已存在，请使用新路径")
    if not report_path.is_relative_to(ROOT) or not source_dir.is_relative_to(ROOT):
        raise SystemExit("来源与报告必须位于工作区")
    if args.archive_dir and (ROOT / args.archive_dir / "REPRODUCTION.json").exists():
        raise SystemExit("归档复现记录已存在；请只读复核，不覆盖采用记录")
    specs = json.loads(pipeline.SPEC_PATH.read_text(encoding="utf-8"))
    results = verify_sources(source_dir, specs)
    passed = all(entry["byteIdentical"] and entry["runtimeUnchanged"] for entry in results)
    archived_results = []
    if passed and args.archive_dir:
        archive_dir = (ROOT / args.archive_dir).resolve()
        if not archive_dir.is_relative_to(ROOT / "src/assets/generated"):
            raise SystemExit("归档目录必须位于 src/assets/generated")
        for entry in results:
            destination = archive_dir / Path(entry["source"]).name
            if destination.exists() and fingerprint(destination) != entry["sourceSha256"]:
                raise SystemExit(f"归档目标已存在且内容不同：{destination}")
        archive_dir.mkdir(parents=True, exist_ok=True)
        for entry in results:
            destination = archive_dir / Path(entry["source"]).name
            if not destination.exists():
                shutil.copyfile(ROOT / entry["source"], destination)
            if fingerprint(destination) != entry["sourceSha256"]:
                raise SystemExit(f"归档指纹不符：{destination}")
        archived_results = verify_sources(archive_dir, specs)
        passed = all(entry["byteIdentical"] and entry["runtimeUnchanged"] for entry in archived_results)
    report = {
        "passed": passed,
        "reproductionEvidence": report_path.relative_to(ROOT).as_posix(),
        "python": platform.python_version(),
        "pillow": PIL.__version__,
        "scope": "仅验证现存 v01 候选与运行时侧视 PNG 的采用关系；不重新生图、不覆盖成品、不声明对外许可。",
        "sources": results,
        "archivedSources": archived_results,
        "pipelineHashes": {path: fingerprint(ROOT / path) for path in [
            "scripts/audit-heavy-weapon-sources.py",
            "scripts/process_weapon_side_assets.py",
            "scripts/inspect_weapon_side_candidates.py",
            "scripts/process_zombie_sprites.py",
            "scripts/weapon_side_specs.json",
        ]},
    }
    report_path.parent.mkdir(parents=True, exist_ok=True)
    with report_path.open("x", encoding="utf-8", newline="\n") as handle:
        json.dump(report, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    if passed and args.archive_dir:
        with (archive_dir / "REPRODUCTION.json").open("x", encoding="utf-8", newline="\n") as handle:
            json.dump(report, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
    print(json.dumps({"passed": passed, "sources": len(results), "archivedSources": len(archived_results)}, ensure_ascii=False))
    if not passed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
