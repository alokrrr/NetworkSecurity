import os
import pickle
import sys
from typing import Any

import numpy as np
import yaml
from sklearn.model_selection import GridSearchCV

from networksecurity.exception.exception import NetworkSecurityException


def read_yaml_file(file_path: str) -> dict:
    try:
        with open(file_path, "r", encoding="utf-8") as file:
            return yaml.safe_load(file) or {}
    except Exception as e:
        raise NetworkSecurityException(e, sys)


def write_yaml_file(file_path: str, content: dict) -> None:
    try:
        os.makedirs(os.path.dirname(file_path), exist_ok=True)
        with open(file_path, "w", encoding="utf-8") as file:
            yaml.safe_dump(content, file)
    except Exception as e:
        raise NetworkSecurityException(e, sys)


def save_object(file_path: str, obj: Any) -> None:
    try:
        os.makedirs(os.path.dirname(file_path), exist_ok=True)
        with open(file_path, "wb") as file:
            pickle.dump(obj, file)
    except Exception as e:
        raise NetworkSecurityException(e, sys)


def load_object(file_path: str) -> Any:
    try:
        with open(file_path, "rb") as file:
            return pickle.load(file)
    except Exception as e:
        raise NetworkSecurityException(e, sys)


def save_numpy_array_data(file_path: str, array: np.ndarray) -> None:
    try:
        os.makedirs(os.path.dirname(file_path), exist_ok=True)
        np.save(file_path, array)
    except Exception as e:
        raise NetworkSecurityException(e, sys)


def load_numpy_array_data(file_path: str) -> np.ndarray:
    try:
        return np.load(file_path)
    except Exception as e:
        raise NetworkSecurityException(e, sys)


def evaluate_models(X_train, y_train, X_test, y_test, models: dict, param: dict) -> dict:
    try:
        model_report = {}
        for name, model in models.items():
            parameter_grid = param.get(name, {})
            if parameter_grid:
                search = GridSearchCV(model, parameter_grid, cv=3, n_jobs=-1)
                search.fit(X_train, y_train)
                fitted_model = search.best_estimator_
            else:
                fitted_model = model.fit(X_train, y_train)

            models[name] = fitted_model
            model_report[name] = fitted_model.score(X_test, y_test)

        return model_report
    except Exception as e:
        raise NetworkSecurityException(e, sys)