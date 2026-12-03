"""Load and score the fitted logistic model with its training preprocessing."""

import logging
from hashlib import sha256
from math import exp
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, Field, FiniteFloat, model_validator

from .failure_features import FEATURE_COLUMNS, Reading, features_for_window


MODEL_PATH = Path(__file__).resolve().parents[3] / "simulator" / "generated" / "live-model.json"
logger = logging.getLogger(__name__)


class FeatureTerm(BaseModel):
    mean: FiniteFloat
    scale: Annotated[FiniteFloat, Field(gt=0)]
    coefficient: FiniteFloat


class FailureModel(BaseModel):
    name: str
    horizon_minutes: Literal[60, 120]
    threshold: Annotated[FiniteFloat, Field(ge=0, le=1.01)]
    intercept: FiniteFloat
    terms: dict[str, FeatureTerm]

    @model_validator(mode="after")
    def check_features(self):
        if self.terms.keys() != set(FEATURE_COLUMNS):
            raise ValueError("The live model must include the same features as training")
        return self

    @property
    def version(self) -> str:
        return sha256(self.model_dump_json().encode("utf-8")).hexdigest()

    def score(self, window: list[Reading]) -> float:
        logit = self.intercept
        for name, value in zip(FEATURE_COLUMNS, features_for_window(window), strict=True):
            term = self.terms[name]
            logit += term.coefficient * (value - term.mean) / term.scale

        if logit >= 0:
            return 1 / (1 + exp(-logit))
        odds = exp(logit)
        return odds / (1 + odds)


def get_failure_model() -> FailureModel | None:
    try:
        return FailureModel.model_validate_json(MODEL_PATH.read_bytes())
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as error:
        logger.warning("Cannot load the live failure model: %s", error)
        return None
