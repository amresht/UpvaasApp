#!/usr/bin/env bash
#
# storage_cleanup.sh - Automated Background Storage Cleanup Routine
#
# Enforces path canonicalization, storage boundary validation, positive integer retention,
# and explicit file extension pattern matching to ensure defensive file deletion.

set -euo pipefail

# Default Configuration
DEFAULT_ALLOWED_EXTENSIONS="tmp,log,bak,old,pkg,sess"
DEFAULT_ALLOWED_STORAGE_ROOTS="/app/storage,/tmp/storage,/var/log/app,/tmp"

TARGET_DIR="${TARGET_DIR:-}"
RETENTION_DAYS="${RETENTION_DAYS:-${RETENTION_AGE:-}}"
ALLOWED_EXTENSIONS="${ALLOWED_EXTENSIONS:-$DEFAULT_ALLOWED_EXTENSIONS}"
ALLOWED_STORAGE_ROOTS="${ALLOWED_STORAGE_ROOTS:-$DEFAULT_ALLOWED_STORAGE_ROOTS}"
DRY_RUN=false
VERBOSE=false

usage() {
    cat <<EOF
Usage: $0 [OPTIONS] [TARGET_DIR] [RETENTION_DAYS] [EXTENSIONS]

Automated storage cleanup script with defensive guards.

Options:
  -d, --dir DIR              Target directory to clean up
  -r, --retention DAYS       Retention threshold in days (positive integer)
  -e, --extensions EXTS      Comma-separated allowed file extensions (e.g. tmp,log,bak)
  --allowed-roots ROOTS      Comma or colon separated allowed storage root directories
  -n, --dry-run              Print files to be deleted without removing them
  -v, --verbose              Enable verbose logging
  -h, --help                 Show this help message
EOF
    exit 1
}

log_info() {
    echo "[INFO] $1"
}

log_error() {
    echo "[ERROR] $1" >&2
}

# Parse CLI arguments
POSITIONAL_ARGS=()
while [[ $# -gt 0 ]]; do
    case "$1" in
        -d|--dir)
            TARGET_DIR="$2"
            shift 2
            ;;
        -r|--retention|--age|-a)
            RETENTION_DAYS="$2"
            shift 2
            ;;
        -e|--extensions)
            ALLOWED_EXTENSIONS="$2"
            shift 2
            ;;
        --allowed-roots)
            ALLOWED_STORAGE_ROOTS="$2"
            shift 2
            ;;
        -n|--dry-run)
            DRY_RUN=true
            shift
            ;;
        -v|--verbose)
            VERBOSE=true
            shift
            ;;
        -h|--help)
            usage
            ;;
        -*)
            log_error "Unknown option: $1"
            usage
            ;;
        *)
            POSITIONAL_ARGS+=("$1")
            shift
            ;;
    esac
done

# Fill from positional arguments if not specified via flags
if [[ -z "$TARGET_DIR" && ${#POSITIONAL_ARGS[@]} -ge 1 ]]; then
    TARGET_DIR="${POSITIONAL_ARGS[0]}"
fi
if [[ -z "$RETENTION_DAYS" && ${#POSITIONAL_ARGS[@]} -ge 2 ]]; then
    RETENTION_DAYS="${POSITIONAL_ARGS[1]}"
fi
if [[ ${#POSITIONAL_ARGS[@]} -ge 3 ]]; then
    ALLOWED_EXTENSIONS="${POSITIONAL_ARGS[2]}"
fi

# Step 1: Validate Retention Threshold (Requirement 3)
validate_retention_days() {
    local val="$1"
    if [[ -z "$val" ]]; then
        log_error "Retention age parameter is missing or empty."
        return 1
    fi
    if [[ ! "$val" =~ ^[0-9]+$ ]]; then
        log_error "Retention age threshold must be a positive integer, got '$val'."
        return 1
    fi
    if [[ "$val" -le 0 ]]; then
        log_error "Retention age threshold must be greater than zero, got '$val'."
        return 1
    fi
    return 0
}

if ! validate_retention_days "$RETENTION_DAYS"; then
    log_error "Aborting execution due to invalid retention parameter."
    exit 1
fi

# Step 2: Path Canonicalization & Existence Check (Requirement 1)
if [[ -z "$TARGET_DIR" ]]; then
    log_error "Target directory parameter is missing or empty."
    exit 1
fi

if [[ ! -e "$TARGET_DIR" ]]; then
    log_error "Target directory '$TARGET_DIR' does not exist."
    exit 1
fi

if [[ ! -d "$TARGET_DIR" ]]; then
    log_error "Target path '$TARGET_DIR' is not a directory."
    exit 1
fi

canonicalize_path() {
    local raw_path="$1"
    if ! command -v realpath >/dev/null 2>&1; then
        log_error "Required system utility 'realpath' is not available."
        return 1
    fi

    local resolved
    if ! resolved=$(realpath "$raw_path" 2>/dev/null); then
        return 1
    fi
    echo "$resolved"
}

CANONICAL_TARGET=""
if ! CANONICAL_TARGET=$(canonicalize_path "$TARGET_DIR"); then
    log_error "Target directory '$TARGET_DIR' could not be resolved."
    exit 1
fi

# Step 3: Verify Storage Boundary / Roots (Requirement 2)
is_within_root() {
    local target="$1"
    local root="$2"

    # Strip trailing slashes unless root '/'
    [[ "$target" != "/" ]] && target="${target%/}"
    [[ "$root" != "/" ]] && root="${root%/}"

    if [[ "$target" == "$root" ]]; then
        return 0
    fi

    if [[ "$target" == "$root"/* ]]; then
        return 0
    fi

    return 1
}

# Process allowed roots
IFS=',:' read -ra ROOT_LIST <<< "$ALLOWED_STORAGE_ROOTS"
VALID_ROOT=false

for root_item in "${ROOT_LIST[@]}"; do
    [[ -z "$root_item" ]] && continue
    # Resolve root path (realpath -m allows non-existing parent check)
    resolved_root=$(realpath -m "$root_item" 2>/dev/null || true)
    [[ -z "$resolved_root" ]] && continue

    if is_within_root "$CANONICAL_TARGET" "$resolved_root"; then
        VALID_ROOT=true
        if [[ "$VERBOSE" == true ]]; then
            log_info "Target directory '$CANONICAL_TARGET' validated against root '$resolved_root'."
        fi
        break
    fi
done

if [[ "$VALID_ROOT" == false ]]; then
    log_error "Target directory '$CANONICAL_TARGET' is not within any allowed storage root: $ALLOWED_STORAGE_ROOTS"
    exit 1
fi

# Step 4: Restrict File Deletions to Explicit Extensions (Requirement 4)
IFS=', ' read -ra EXT_TOKENS <<< "$ALLOWED_EXTENSIONS"
VALID_EXTS=()

for token in "${EXT_TOKENS[@]}"; do
    token="${token#.}" # Strip leading dot if present
    token="$(echo "$token" | xargs)" # Trim whitespace
    if [[ -n "$token" && "$token" =~ ^[a-zA-Z0-9_-]+$ ]]; then
        VALID_EXTS+=("$token")
    fi
done

if [[ ${#VALID_EXTS[@]} -eq 0 ]]; then
    log_error "No valid file extensions specified for cleanup filter."
    exit 1
fi

FIND_EXT_CLAUSE=()
FIND_EXT_CLAUSE+=("(")
FIRST_EXT=true
for ext in "${VALID_EXTS[@]}"; do
    if [[ "$FIRST_EXT" == true ]]; then
        FIND_EXT_CLAUSE+=("-name" "*.$ext")
        FIRST_EXT=false
    else
        FIND_EXT_CLAUSE+=("-o" "-name" "*.$ext")
    fi
done
FIND_EXT_CLAUSE+=(")")

# Step 5: Execute Purge Routine (Requirement 5)
log_info "Starting storage cleanup on canonical directory: $CANONICAL_TARGET"
log_info "Retention threshold: $RETENTION_DAYS day(s)"
log_info "Allowed extensions: ${VALID_EXTS[*]}"

if [[ "$DRY_RUN" == true ]]; then
    log_info "DRY RUN MODE: Listing target files matching criteria..."
    find "$CANONICAL_TARGET" -type f "${FIND_EXT_CLAUSE[@]}" -mtime "+$RETENTION_DAYS" -print
    log_info "Dry run completed."
else
    # Find matching expired files and remove them
    DELETED_COUNT=0
    while IFS= read -r -d '' file; do
        if [[ "$VERBOSE" == true ]]; then
            log_info "Deleting expired file: $file"
        fi
        rm -f "$file"
        ((DELETED_COUNT++)) || true
    done < <(find "$CANONICAL_TARGET" -type f "${FIND_EXT_CLAUSE[@]}" -mtime "+$RETENTION_DAYS" -print0)

    log_info "Storage cleanup completed successfully. Removed $DELETED_COUNT file(s)."
fi

exit 0
