import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest

from app.services.media import MediaValidationError, preprocess_audio, probe_media


def test_ffprobe_failure_has_safe_message(tmp_path: Path):
    with patch("subprocess.run", side_effect=subprocess.CalledProcessError(1, "ffprobe")):
        with pytest.raises(MediaValidationError, match="corrompido"):
            probe_media(tmp_path / "bad.mp3")


def test_ffmpeg_failure_has_safe_message(tmp_path: Path):
    with patch("subprocess.run", side_effect=subprocess.CalledProcessError(1, "ffmpeg")):
        with pytest.raises(MediaValidationError, match="FFmpeg"):
            preprocess_audio(tmp_path / "in.mp3", tmp_path / "out.wav")
