// Описание типов для пакета ml-random-forest (у него нет собственных типов).
declare module "ml-random-forest" {
  export class RandomForestClassifier {
    constructor(options?: Record<string, unknown>);
    train(X: number[][], y: number[]): void;
    predict(X: number[][]): number[];
    toJSON(): unknown;
    static load(model: unknown): RandomForestClassifier;
  }
}
