#!/bin/sh
set -eu

bin_dir="$HOME/.local/share/vira-make/bin"
export PATH="$bin_dir:$PATH"

case "$(uname -m)" in
  x86_64) pandoc_arch=amd64; typst_arch=x86_64 ;;
  aarch64|arm64) pandoc_arch=arm64; typst_arch=aarch64 ;;
  *) echo 'Arquitetura não suportada pelo instalador de Pandoc e Typst.' >&2; exit 1 ;;
esac

mkdir -p "$bin_dir"
tmp=$(mktemp -d "$bin_dir/.setup.XXXXXX")
trap 'rm -rf "$tmp"' EXIT

fetch() {
  curl -fsSL --retry 2 --max-time 120 "$1" -o "$2"
}

if ! command -v pandoc >/dev/null 2>&1; then
  fetch "https://github.com/jgm/pandoc/releases/download/3.8.3/pandoc-3.8.3-linux-$pandoc_arch.tar.gz" "$tmp/pandoc.tar.gz"
  tar -xzf "$tmp/pandoc.tar.gz" -C "$tmp" --strip-components=2 pandoc-3.8.3/bin/pandoc
  "$tmp/pandoc" --version
  mv "$tmp/pandoc" "$bin_dir/pandoc"
fi

if ! command -v typst >/dev/null 2>&1; then
  target="typst-$typst_arch-unknown-linux-musl"
  fetch "https://github.com/typst/typst/releases/download/v0.14.2/$target.tar.xz" "$tmp/typst.tar.xz"
  tar -xJf "$tmp/typst.tar.xz" -C "$tmp" --strip-components=1 "$target/typst"
  "$tmp/typst" --version
  mv "$tmp/typst" "$bin_dir/typst"
fi
