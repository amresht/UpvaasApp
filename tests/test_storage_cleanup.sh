#!/usr/bin/env bash
#
# test_storage_cleanup.sh - Automated Test Suite for storage_cleanup.sh
#

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CLEANUP_SCRIPT="$SCRIPT_DIR/../scripts/storage_cleanup.sh"

TEST_BASE_DIR="/tmp/storage_cleanup_test_env_$$"
mkdir -p "$TEST_BASE_DIR"

trap 'rm -rf "$TEST_BASE_DIR"' EXIT

PASSED_TESTS=0
FAILED_TESTS=0

run_test() {
    local test_name="$1"
    shift
    echo -n "Running Test: $test_name ... "
    if "$@"; then
        echo "PASSED"
        ((PASSED_TESTS++)) || true
    else
        echo "FAILED"
        ((FAILED_TESTS++)) || true
    fi
}

assert_exit_code() {
    local expected_code="$1"
    shift
    local actual_code=0
    "$@" >/dev/null 2>&1 || actual_code=$?
    if [[ "$actual_code" -eq "$expected_code" ]]; then
        return 0
    else
        echo "Expected exit code $expected_code, got $actual_code" >&2
        return 1
    fi
}

# --- Test 1: Non-existent Target Directory Fails Gracefully ---
test_non_existent_target_dir() {
    local non_existent_dir="$TEST_BASE_DIR/non_existent_path"
    local output
    output=$("$CLEANUP_SCRIPT" -d "$non_existent_dir" -r 5 --allowed-roots "$TEST_BASE_DIR" 2>&1 || true)
    
    if [[ "$output" =~ "does not exist" ]]; then
        return 0
    else
        echo "Output did not contain expected error message. Output was: $output" >&2
        return 1
    fi
}

# --- Test 2: Target Outside Designated Storage Roots Is Blocked ---
test_outside_storage_root_blocked() {
    local allowed_root="$TEST_BASE_DIR/allowed_root"
    local outside_root="$TEST_BASE_DIR/outside_root"
    mkdir -p "$allowed_root" "$outside_root"

    # Put a dummy expired file in outside_root
    touch -t 202001010000 "$outside_root/old_file.tmp"

    local exit_code=0
    "$CLEANUP_SCRIPT" -d "$outside_root" -r 5 --allowed-roots "$allowed_root" >/dev/null 2>&1 || exit_code=$?

    if [[ "$exit_code" -ne 1 ]]; then
        echo "Expected exit code 1 when target is outside allowed storage root, got $exit_code" >&2
        return 1
    fi

    # Verify file was NOT deleted
    if [[ ! -f "$outside_root/old_file.tmp" ]]; then
        echo "File outside allowed root was incorrectly deleted!" >&2
        return 1
    fi

    return 0
}

# --- Test 3: Retention Parameter Validation ---
test_retention_validation() {
    local target_dir="$TEST_BASE_DIR/retention_test"
    mkdir -p "$target_dir"

    # Test 3a: Zero retention
    local code_zero=0
    "$CLEANUP_SCRIPT" -d "$target_dir" -r 0 --allowed-roots "$TEST_BASE_DIR" >/dev/null 2>&1 || code_zero=$?
    [[ "$code_zero" -eq 1 ]] || { echo "Zero retention allowed!"; return 1; }

    # Test 3b: Negative retention
    local code_neg=0
    "$CLEANUP_SCRIPT" -d "$target_dir" -r -5 --allowed-roots "$TEST_BASE_DIR" >/dev/null 2>&1 || code_neg=$?
    [[ "$code_neg" -eq 1 ]] || { echo "Negative retention allowed!"; return 1; }

    # Test 3c: Floating point retention
    local code_float=0
    "$CLEANUP_SCRIPT" -d "$target_dir" -r 1.5 --allowed-roots "$TEST_BASE_DIR" >/dev/null 2>&1 || code_float=$?
    [[ "$code_float" -eq 1 ]] || { echo "Float retention allowed!"; return 1; }

    # Test 3d: Non-numeric retention
    local code_str=0
    "$CLEANUP_SCRIPT" -d "$target_dir" -r "invalid_age" --allowed-roots "$TEST_BASE_DIR" >/dev/null 2>&1 || code_str=$?
    [[ "$code_str" -eq 1 ]] || { echo "Non-numeric retention allowed!"; return 1; }

    return 0
}

# --- Test 4: Strict Extension Rules Matching ---
test_strict_extension_matching() {
    local target_dir="$TEST_BASE_DIR/extension_test"
    mkdir -p "$target_dir"

    # Create old files (dated back to 2020) with various extensions
    touch -t 202001010000 "$target_dir/file.tmp"
    touch -t 202001010000 "$target_dir/file.log"
    touch -t 202001010000 "$target_dir/file.txt"
    touch -t 202001010000 "$target_dir/file.swift"
    touch -t 202001010000 "$target_dir/file.sql"
    touch -t 202001010000 "$target_dir/no_extension_file"

    # Run cleanup specifying allowed extensions "tmp,log"
    "$CLEANUP_SCRIPT" -d "$target_dir" -r 5 -e "tmp,log" --allowed-roots "$TEST_BASE_DIR" >/dev/null 2>&1

    # Allowed extensions must be deleted
    [[ ! -f "$target_dir/file.tmp" ]] || { echo "file.tmp was not deleted!"; return 1; }
    [[ ! -f "$target_dir/file.log" ]] || { echo "file.log was not deleted!"; return 1; }

    # Non-allowed extensions MUST remain untouched
    [[ -f "$target_dir/file.txt" ]] || { echo "file.txt was incorrectly deleted!"; return 1; }
    [[ -f "$target_dir/file.swift" ]] || { echo "file.swift was incorrectly deleted!"; return 1; }
    [[ -f "$target_dir/file.sql" ]] || { echo "file.sql was incorrectly deleted!"; return 1; }
    [[ -f "$target_dir/no_extension_file" ]] || { echo "no_extension_file was incorrectly deleted!"; return 1; }

    return 0
}

# --- Test 5: Successful Routine Purge with Relative Path Resolution ---
test_successful_routine_purge() {
    local target_dir="$TEST_BASE_DIR/valid_purge"
    mkdir -p "$target_dir"

    # Expired file
    touch -t 202001010000 "$target_dir/expired.bak"
    # Fresh file (created now)
    touch "$target_dir/fresh.bak"

    # Test path resolution using relative path component
    local relative_target="$target_dir/../valid_purge"

    "$CLEANUP_SCRIPT" -d "$relative_target" -r 5 -e "bak" --allowed-roots "$TEST_BASE_DIR" >/dev/null 2>&1

    # Expired file should be deleted
    [[ ! -f "$target_dir/expired.bak" ]] || { echo "expired.bak was not deleted!"; return 1; }
    # Fresh file should be preserved
    [[ -f "$target_dir/fresh.bak" ]] || { echo "fresh.bak was incorrectly deleted!"; return 1; }

    return 0
}

echo "=== Starting Test Suite for storage_cleanup.sh ==="
run_test "Non-Existent Target Directory Handling" test_non_existent_target_dir
run_test "Boundary Check / Outside Storage Roots Prevention" test_outside_storage_root_blocked
run_test "Retention Age Numeric & Positive Validation" test_retention_validation
run_test "Strict File Extension Filtering" test_strict_extension_matching
run_test "Successful Purge Execution & Path Canonicalization" test_successful_routine_purge

echo "=== Test Results ==="
echo "Passed: $PASSED_TESTS"
echo "Failed: $FAILED_TESTS"

if [[ "$FAILED_TESTS" -eq 0 ]]; then
    echo "All tests passed successfully!"
    exit 0
else
    echo "Some tests failed."
    exit 1
fi
