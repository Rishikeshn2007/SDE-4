import pytest
from scripts.manual_week4_test import run

@pytest.fixture(params=[1000, 3000])
def session_chunks(request):
    return request.param

def test_week4_regressions(session_chunks):
    assert run(session_chunks, 10)['result'].startswith('PASS')


def test_stream_matches_pcm():
    from academia_audio import MockMicrophone
    source = MockMicrophone(duration_s=.137, chunk_ms=20)
    assert b"".join(c.data for c in source.stream()) == source.generate_pcm()
