"""Canonical UTC sample timestamps. Legacy correction is explicit, never inferred from polling lag."""
from datetime import datetime, timezone, timedelta
import math

def sample_timestamp(row, legacy_offset_seconds=0):
    epoch = row.get('recorded_at_epoch_ms')
    if epoch not in (None, '', 'null'):
        value = float(epoch)
        if not math.isfinite(value) or not 0 <= value <= 253402300799000:
            raise ValueError('Invalid recordedAtEpochMs')
        # Canonical epoch always wins; legacy offsets MUST NOT affect new records.
        return datetime.fromtimestamp(value / 1000, timezone.utc)
    if not isinstance(legacy_offset_seconds, int) or abs(legacy_offset_seconds) > 14*3600:
        raise ValueError('Invalid legacy timestamp correction')
    recorded = row['recorded_at']
    if not isinstance(recorded, datetime): raise ValueError('Invalid recorded_at')
    if recorded.tzinfo is not None:
        return recorded.astimezone(timezone.utc)
    return recorded.replace(tzinfo=timezone.utc) + timedelta(seconds=legacy_offset_seconds)
