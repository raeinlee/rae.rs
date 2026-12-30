import pytest

import helpers as h


@pytest.fixture(scope="session")
def records():
    """Genesis, an older state, and the state of helpers.DOCS."""
    genesis = h.seal(h.genesis_header())
    one = h.seal(h.block_header(1, genesis, h.root_of(h.OLD_DOCS)))
    two = h.seal(h.block_header(2, one, h.root_of(h.DOCS)))
    return [genesis, one, two]


@pytest.fixture
def site(tmp_path, records):
    root = tmp_path / "site"
    h.write_site(root, records)
    return root
