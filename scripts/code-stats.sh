#!/usr/bin/env bash
# Run from anywhere in the target Git worktree.
set -euo pipefail

die() { printf 'error: %s\n' "$*" >&2; exit 1; }
mode=${1:-report}
case $mode in
    report|write|stage) ;;
    *) die "usage: stats.sh [report|write|stage] [git pathspec ...]" ;;
esac
if (( $# )); then shift; fi

root=$(git rev-parse --show-toplevel)
cd "$root"
export PATH="$root/.tools/bin:$PATH"
command -v cloc >/dev/null || die "missing cloc (apt install cloc or brew install cloc)"

report=STATS.md
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
trap 'exit 1' HUP INT TERM

if [[ $mode == report ]]; then
    scope="Working tree, including non-ignored untracked files."
    source_dir=$root
    git ls-files -z --cached --others --exclude-standard -- "$@" > "$tmp/paths"
else
    scope="Staged contents from the Git index."
    [[ ! -L $report && ( ! -e $report || -f $report ) ]] || die "$report must be a regular file"
    source_dir=$tmp/index
    mkdir "$source_dir"
    git ls-files -z --cached -- "$@" > "$tmp/paths"
    git checkout-index --ignore-skip-worktree-bits --prefix="$source_dir/" -z --stdin < "$tmp/paths"
fi

# cloc reads one path per line: skip the snapshot and symlinks, alias paths with line breaks.
cloc_file_list() {
    local path parent alias
    while IFS= read -r -d '' path; do
        [[ $path != "$report" && -f $path && ! -L $path ]] || continue
        # A tracked directory can have been replaced with a symlink in the worktree.
        parent=$path
        while [[ $parent == */* ]]; do
            parent=${parent%/*}
            [[ ! -L $parent ]] || continue 2
        done
        if [[ $path == *[$'\n\r']* ]]; then
            # Keep the file name's suffix for language detection.
            alias=${path##*/}
            alias=$(mktemp -d "$tmp/file.XXXXXX")/${alias//[$'\n\r']/_}
            cp -- "$path" "$alias"
            printf '%s\n' "$alias"
        else
            printf './%s\n' "$path"
        fi
    done
}
(cd "$source_dir" && cloc_file_list < "$tmp/paths") > "$tmp/list"

# Print cloc's Markdown table without its banner and its rule above the SUM row.
cloc_table() {
    (cd "$source_dir" && cloc --config=/dev/null --list-file="$tmp/list" --md --hide-rate --sum-one --quiet "$@") |
        sed -e '1,/^$/d' -e '/^-*|-/d'
}

render_report() {
    printf '# Repository code statistics\n\n%s Counted with cloc %s.\n' "$scope" "$(cloc --version)"
    local counts
    counts=$(cloc_table)
    if [[ -z $counts ]]; then
        printf '\ncloc found no countable files.\n'
        return
    fi
    printf '\n## Line counts\n\n%s\n' "$counts"
    printf "\n## Percentages\n\nEach language's lines split into blank, comment and code.\n\n"
    cloc_table --by-percent cmb
}

if [[ $mode == report ]]; then
    render_report
    exit 0
fi
# Build the snapshot beside its target so the rename is atomic.
output=$(mktemp "./.code-stats.XXXXXX")
trap 'rm -rf -- "$tmp" "$output"' EXIT
render_report > "$output"
if ! cmp -s "$output" "$report"; then
    chmod +r "$output"
    mv -f -- "$output" "$report"
fi
if [[ $mode == stage ]]; then git add -- "$report"; fi
printf 'report: %s\n' "$root/$report"
