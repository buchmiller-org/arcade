#!/usr/bin/env python3
"""
The Arcade repository validator.

Enforces architecture rules from AGENTS.md:
1. No domain-root absolute paths (except root index.html link back to "/")
2. Card synchronization between index.html and game directories
3. Required page metadata (<title>, viewport, meta description, back link)
4. No CSS @import of Google Fonts
5. No cross-game asset imports (games may only reference ../ and ../styles.css)
6. Every .game-card in index.html contains an inline <svg> with viewBox="0 0 240 160"

Exit code: 0 on success, 1 on any violation.
"""

import re
import sys
from html.parser import HTMLParser
from pathlib import Path

IGNORED_DIRS = {'.git', '.github', '.agents', '.templates', 'docs', 'scripts', 'node_modules', 'dist'}


class HTMLCardExtractor(HTMLParser):
    """Extracts game card links from index.html."""
    def __init__(self):
        super().__init__()
        self.cards = []

    def handle_starttag(self, tag, attrs):
        if tag == 'a':
            attr_dict = dict(attrs)
            href = attr_dict.get('href', '')
            classes = attr_dict.get('class', '').split()
            is_card = any('card' in cls.lower() for cls in classes)
            if is_card and href and not href.startswith(('http://', 'https://', '../', '/', '#')):
                slug = href.strip('/').split('/')[0]
                if slug:
                    self.cards.append(slug)


def get_repo_root() -> Path:
    return Path(__file__).resolve().parent.parent


def iter_game_dirs(repo_root: Path):
    for d in sorted(repo_root.iterdir()):
        if d.is_dir() and not d.name.startswith('.') and d.name not in IGNORED_DIRS:
            yield d


def check_domain_root_absolute_paths(repo_root: Path) -> list[str]:
    errors = []
    attr_pattern = re.compile(r'(href|src)\s*=\s*["\'](/[^"\']*)["\']', re.IGNORECASE)
    css_url_pattern = re.compile(r'url\(\s*["\']?(/[^"\'\)]+)["\']?\s*\)', re.IGNORECASE)

    for path in repo_root.rglob('*'):
        if any(part in IGNORED_DIRS for part in path.parts):
            continue
        if path.suffix not in ('.html', '.css', '.js'):
            continue

        content = path.read_text(encoding='utf-8', errors='ignore')
        rel_path = path.relative_to(repo_root)
        scan_content = (
            re.sub(r'<!--.*?-->', '', content, flags=re.DOTALL)
            if path.suffix == '.html'
            else content
        )

        for match in attr_pattern.finditer(scan_content):
            attr_name, val = match.groups()
            if rel_path == Path('index.html') and attr_name.lower() == 'href' and val == '/':
                continue
            errors.append(f"{rel_path}: Domain-root absolute path found in {attr_name}=\"{val}\" (must use relative path)")

        for match in css_url_pattern.finditer(scan_content):
            val = match.group(1)
            errors.append(f"{rel_path}: Domain-root absolute path found in url({val})")

    return errors


def check_landing_cards(repo_root: Path) -> list[str]:
    errors = []
    index_file = repo_root / 'index.html'
    if not index_file.is_file():
        return ["Missing root index.html"]

    parser = HTMLCardExtractor()
    parser.feed(index_file.read_text(encoding='utf-8', errors='ignore'))
    card_slugs = set(parser.cards)
    disk_dirs = {d.name for d in iter_game_dirs(repo_root) if (d / 'index.html').is_file()}

    for missing in sorted(disk_dirs - card_slugs):
        errors.append(f"Directory '{missing}/' exists but has no corresponding card in index.html")
    for missing in sorted(card_slugs - disk_dirs):
        errors.append(f"index.html: Card points to '{missing}/' but {missing}/index.html does not exist")

    return errors


def check_landing_card_svg_artwork(repo_root: Path) -> list[str]:
    """Ensures every .game-card in index.html includes an inline <svg viewBox="0 0 240 160">."""
    index_file = repo_root / 'index.html'
    if not index_file.is_file():
        return ["Missing root index.html"]

    class CardSVGExtractor(HTMLParser):
        def __init__(self):
            super().__init__()
            self.current_card = None
            self.cards = []

        def handle_starttag(self, tag, attrs):
            attr_dict = dict(attrs)
            if tag == 'a':
                classes = attr_dict.get('class', '').split()
                if 'game-card' in classes:
                    label = attr_dict.get('href') or attr_dict.get('id') or 'unknown-card'
                    self.current_card = {'label': label, 'viewboxes': []}
            elif tag == 'svg' and self.current_card is not None:
                raw_vb = attr_dict.get('viewbox', '')
                normalized_vb = ' '.join(raw_vb.split())
                self.current_card['viewboxes'].append(normalized_vb)

        def handle_endtag(self, tag):
            if tag == 'a' and self.current_card is not None:
                self.cards.append(self.current_card)
                self.current_card = None

    parser = CardSVGExtractor()
    parser.feed(index_file.read_text(encoding='utf-8', errors='ignore'))

    errors = []
    for card in parser.cards:
        label = card['label']
        viewboxes = card['viewboxes']
        if not viewboxes:
            errors.append(f"index.html: .game-card '{label}' is missing inline <svg> artwork")
        elif '0 0 240 160' not in viewboxes:
            found = ', '.join(repr(vb) for vb in viewboxes)
            errors.append(f"index.html: .game-card '{label}' must have an inline <svg> with viewBox=\"0 0 240 160\" (found: {found})")

    return errors


def check_page_metadata_and_backlinks(repo_root: Path) -> list[str]:
    errors = []
    for game_dir in iter_game_dirs(repo_root):
        index_file = game_dir / 'index.html'
        if not index_file.is_file():
            errors.append(f"{game_dir.name}/: Missing index.html")
            continue

        content = index_file.read_text(encoding='utf-8', errors='ignore')
        rel_file = index_file.relative_to(repo_root)

        title_match = re.search(r'<title>([^<]+)</title>', content, re.IGNORECASE)
        if not title_match or not title_match.group(1).strip():
            errors.append(f"{rel_file}: Missing or empty <title>")

        if not re.search(r'<meta[^>]+name=["\']viewport["\']', content, re.IGNORECASE):
            errors.append(f"{rel_file}: Missing <meta name=\"viewport\">")

        desc_match = re.search(r'<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']+)["\']', content, re.IGNORECASE)
        if not desc_match:
            desc_match = re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+name=["\']description["\']', content, re.IGNORECASE)
        if not desc_match or not desc_match.group(1).strip():
            errors.append(f"{rel_file}: Missing or empty <meta name=\"description\">")

        if not re.search(r'<a[^>]+href=["\']\.\./(?:index\.html)?["\']', content, re.IGNORECASE):
            errors.append(f"{rel_file}: Missing back link to Arcade (expected <a href=\"../\">)")

    return errors


def check_no_css_font_imports(repo_root: Path) -> list[str]:
    errors = []
    font_import_pattern = re.compile(r'@import\s+[^;]*fonts\.googleapis\.com', re.IGNORECASE)

    for path in repo_root.rglob('*'):
        if any(part in IGNORED_DIRS for part in path.parts):
            continue
        if path.suffix not in ('.css', '.html'):
            continue
        content = path.read_text(encoding='utf-8', errors='ignore')
        if font_import_pattern.search(content):
            errors.append(f"{path.relative_to(repo_root)}: CSS @import of Google Fonts detected. Use HTML <link> tags instead.")

    return errors


def check_no_cross_project_asset_imports(repo_root: Path) -> list[str]:
    errors = []
    link_pattern = re.compile(r'(?:href|src)\s*=\s*["\']([^"\']+)["\']', re.IGNORECASE)
    css_url_pattern = re.compile(r'url\(\s*["\']?([^"\'\)]+)["\']?\s*\)', re.IGNORECASE)

    for game_dir in iter_game_dirs(repo_root):
        for file_path in game_dir.rglob('*'):
            if file_path.suffix not in ('.html', '.css', '.js'):
                continue
            content = file_path.read_text(encoding='utf-8', errors='ignore')
            rel_file = file_path.relative_to(repo_root)

            urls = [m.group(1) for m in link_pattern.finditer(content)]
            urls += [m.group(1) for m in css_url_pattern.finditer(content)]

            for url in urls:
                url_clean = url.split('?')[0].split('#')[0].strip()
                if url_clean.startswith(('http://', 'https://', 'data:', 'javascript:', '#', 'mailto:')):
                    continue
                if url_clean in ('../', '../index.html', '../styles.css'):
                    continue
                if url_clean.startswith('../'):
                    errors.append(f"{rel_file}: Disallowed cross-project or parent asset reference '{url}'")

    return errors


def main():
    repo_root = get_repo_root()
    print("=" * 60)
    print(f"arcade repository check: {repo_root}")
    print("=" * 60)

    checks = [
        ("No domain-root absolute paths", check_domain_root_absolute_paths),
        ("Landing card synchronization", check_landing_cards),
        ("Page metadata and back links", check_page_metadata_and_backlinks),
        ("No CSS @import for Google Fonts", check_no_css_font_imports),
        ("No cross-game asset leaks", check_no_cross_project_asset_imports),
        ("Landing card inline 240x160 SVG artwork", check_landing_card_svg_artwork),
    ]

    total_errors = 0
    for name, check_fn in checks:
        errors = check_fn(repo_root)
        if errors:
            print(f"\n[FAIL] {name} ({len(errors)} error{'s' if len(errors) != 1 else ''}):")
            for err in errors:
                print(f"  ✗ {err}")
            total_errors += len(errors)
        else:
            print(f"[PASS] {name}")

    print("\n" + "=" * 60)
    if total_errors > 0:
        print(f"FAILED: Found {total_errors} violation(s).")
        sys.exit(1)
    else:
        print("SUCCESS: All repository checks passed.")
        sys.exit(0)


if __name__ == '__main__':
    main()
