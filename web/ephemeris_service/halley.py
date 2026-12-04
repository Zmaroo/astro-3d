"""Read the pinned Horizons Type 21 ephemeris for comet 1P/Halley."""

from collections.abc import Iterator
from contextlib import contextmanager
from hashlib import file_digest
from pathlib import Path
from types import ModuleType
from typing import NamedTuple

from numpy import array, float64
from numpy.typing import NDArray
from skyfield.constants import AU_KM, DAY_S, T0
from skyfield.timelib import Time

HALLEY_KERNEL = Path(__file__).with_name("data") / "halley-1968-2063.bsp"
HALLEY_SHA256 = "6f552bb7163b5649b7b689e1dce87a996a391bd596116be635e654ceee133aaf"
HALLEY_TARGET = 1000036


class _OrbitSegment(NamedTuple):
    start: float
    stop: float
    descriptor: NDArray[float64]


class HalleyKernel:
    def __init__(self, spice: ModuleType, handle: int):
        self._spice = spice
        self._handle = handle
        # The backward search gives later SPK segments priority at their joins.
        spice.dafbbs(handle)
        segments = []
        while spice.daffpa():
            descriptor = spice.dafgs(5)
            (start, stop), codes = spice.dafus(descriptor, 2, 6)
            if tuple(codes[:4]) != (HALLEY_TARGET, 10, 1, 21):
                raise ValueError("The Halley kernel requires Sun-centered J2000 Type 21 segments.")
            segments.append(_OrbitSegment(float(start), float(stop), descriptor))
        if not segments:
            raise ValueError("The Halley kernel contains no ephemeris segments.")
        self._segments = tuple(segments)

    def heliocentric_positions_au(self, time: Time) -> NDArray[float64] | None:
        """Return a batch of ICRF positions if every sample is covered."""
        seconds = (time.whole - T0) * DAY_S + time.tdb_fraction * DAY_S
        positions = []
        for epoch in seconds:
            segment = next(
                (s for s in self._segments if s.start <= epoch <= s.stop), None
            )
            if segment is None:
                return None
            try:
                _, state, _ = self._spice.spkpvn(self._handle, segment.descriptor, float(epoch))
            except self._spice.SpiceyError as exc:
                raise RuntimeError("Unable to evaluate the pinned Halley ephemeris.") from exc
            positions.append(state[:3] / AU_KM)
        return array(positions)


@contextmanager
def open_halley_kernel() -> Iterator[HalleyKernel | None]:
    """Yield the bundled ephemeris when the existing small-body extra is installed."""
    try:
        import spiceypy
    except ModuleNotFoundError as exc:
        if exc.name != "spiceypy":
            raise
        yield None
        return

    with HALLEY_KERNEL.open("rb") as file:
        if file_digest(file, "sha256").hexdigest() != HALLEY_SHA256:
            raise ValueError("The Halley kernel does not match the pinned JPL Horizons SHA-256.")

    handle = spiceypy.dafopr(str(HALLEY_KERNEL))
    try:
        yield HalleyKernel(spiceypy, handle)
    finally:
        spiceypy.dafcls(handle)
