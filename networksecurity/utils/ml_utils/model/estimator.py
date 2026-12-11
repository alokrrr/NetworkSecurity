from sklearn.pipeline import Pipeline


class NetworkModel:
    def __init__(self, preprocessor: Pipeline, model):
        self.preprocessor = preprocessor
        self.model = model

    def predict(self, features):
        transformed_features = self.preprocessor.transform(features)
        return self.model.predict(transformed_features)