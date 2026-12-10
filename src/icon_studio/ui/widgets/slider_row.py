"""A labelled slider with a live value readout.

QSlider only handles integers, so values are scaled by 10**decimals internally.
Use set_value() for programmatic changes; it doesn't emit unless asked to.
"""

from __future__ import annotations

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import QHBoxLayout, QLabel, QSlider, QWidget

LABEL_WIDTH: int = 96
READOUT_WIDTH: int = 60


class SliderRow(QWidget):
    valueChanged = Signal(float)

    def __init__(self, label: str, minimum: float, maximum: float, value: float, *,
                 decimals: int = 0, suffix: str = "", parent: QWidget | None = None) -> None:
        super().__init__(parent)
        if maximum <= minimum:
            raise ValueError("maximum must be greater than minimum")
        self._decimals = max(0, int(decimals))
        self._scale = 10 ** self._decimals
        self._suffix = suffix

        self._title = QLabel(label)
        self._title.setFixedWidth(LABEL_WIDTH)

        self._slider = QSlider(Qt.Horizontal)
        self._slider.setRange(round(minimum * self._scale), round(maximum * self._scale))

        self._readout = QLabel()
        self._readout.setFixedWidth(READOUT_WIDTH)
        self._readout.setAlignment(Qt.AlignRight | Qt.AlignVCenter)

        layout = QHBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(8)
        layout.addWidget(self._title)
        layout.addWidget(self._slider, 1)
        layout.addWidget(self._readout)

        self._slider.valueChanged.connect(self._on_slider)
        self.set_value(value)

    def value(self) -> float:
        return self._slider.value() / self._scale

    def set_value(self, value: float, *, emit: bool = False) -> None:
        self._slider.blockSignals(True)
        self._slider.setValue(round(value * self._scale))
        self._slider.blockSignals(False)
        self._update_readout()
        if emit:
            self.valueChanged.emit(self.value())

    def set_label(self, text: str) -> None:
        self._title.setText(text)

    def _on_slider(self, raw: int) -> None:
        self._update_readout()
        self.valueChanged.emit(raw / self._scale)

    def _update_readout(self) -> None:
        self._readout.setText(f"{self.value():.{self._decimals}f}{self._suffix}")
