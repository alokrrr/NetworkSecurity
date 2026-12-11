from sklearn.metrics import f1_score, precision_score, recall_score

from networksecurity.entity.artifact_entity import ClassificationMetricArtifact


def get_classification_score(y_true, y_pred) -> ClassificationMetricArtifact:
    return ClassificationMetricArtifact(
        f1_score=float(f1_score(y_true, y_pred, zero_division=0)),
        precision_score=float(precision_score(y_true, y_pred, zero_division=0)),
        recall_score=float(recall_score(y_true, y_pred, zero_division=0)),
    )