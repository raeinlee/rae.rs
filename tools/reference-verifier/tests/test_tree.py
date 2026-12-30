"""Trees and proofs, against a separate implementation of the RFC 6962 definitions."""

import helpers as h
import pytest
import verify

LEAVES = [h.sha(bytes([i])) for i in range(70)]


@pytest.mark.parametrize("size", [*range(1, 34), 63, 64, 65, 70])
def test_every_index_of_every_size(size):
    leaves = LEAVES[:size]
    root = verify.tree_root(leaves)
    assert root == h.mth(leaves)
    for m, leaf in enumerate(leaves):
        proof = h.audit_path(m, leaves)
        assert verify.proof_problem(m, size, leaf, proof, root) is None
        assert verify.proof_problem(m, size, leaf, proof, h.sha(b"")) == "proof-wrong-root"
        assert verify.proof_problem(m, size, leaf, [*proof, root], root) == "proof-too-long"
        if proof:
            assert verify.proof_problem(m, size, leaf, proof[:-1], root) == "proof-too-short"
        if len(proof) > 1:
            assert verify.proof_problem(m, size, leaf, proof[::-1], root) == "proof-wrong-root"
        other = LEAVES[size % 70] if size < 70 else h.sha(b"other")
        assert verify.proof_problem(m, size, other, proof, root) == "proof-wrong-root"


@pytest.mark.parametrize("index, size", [(0, 0), (1, 0), (1, 1), (3, 3), (2**52, 3)])
def test_index_outside_the_tree(index, size):
    assert verify.proof_problem(index, size, LEAVES[0], [], LEAVES[0]) == "index-outside-tree"


def test_one_leaf_is_its_own_root():
    assert verify.tree_root(LEAVES[:1]) == LEAVES[0]
    assert verify.proof_problem(0, 1, LEAVES[0], [], LEAVES[0]) is None


def test_the_last_leaf_is_not_duplicated():
    assert verify.tree_root(LEAVES[:3]) != verify.tree_root([*LEAVES[:3], LEAVES[2]])


def test_a_neighbour_index_fails():
    leaves = LEAVES[:8]
    proof = h.audit_path(4, leaves)
    assert verify.proof_problem(5, 8, leaves[4], proof, h.mth(leaves)) == "proof-wrong-root"


def test_a_false_tree_size_can_pass():
    """The size is not committed to by the root: a gap in the spec, recorded in README.md."""
    leaves = LEAVES[:3]
    proof = h.audit_path(0, leaves)
    assert verify.proof_problem(0, 4, leaves[0], proof, h.mth(leaves)) is None
