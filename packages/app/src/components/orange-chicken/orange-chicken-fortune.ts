import type { KitchenRun } from './orange-chicken-order-board';

// The English gloss is lesson content shown in both locales.
type Lesson = readonly [hanzi: string, pinyin: string, gloss: string];
const fallback: Lesson = ['芯片', 'xīn piàn', 'chip'];
/** Select a vocabulary word from the actual accelerator or framework on this slip. */
const words: [RegExp, Lesson][] = [
  [/dynamo/i, ['动力', 'dòng lì', 'power']],
  [/trt|tensorrt/i, ['张量', 'zhāng liàng', 'tensor']],
  [/sglang/i, ['语言', 'yǔ yán', 'language']],
  [/vllm/i, ['模型', 'mó xíng', 'model']],
  [/b200|b300|gb/i, ['加速', 'jiā sù', 'acceleration']],
  [/nvl/i, ['互连', 'hù lián', 'interconnect']],
  [/h100|h200/i, ['计算', 'jì suàn', 'computation']],
  [/mi3/i, ['显存', 'xiǎn cún', 'graphics memory']],
  [/tpu|trn/i, ['矩阵', 'jǔ zhèn', 'matrix']],
  [/mtp|spec/i, ['预测', 'yù cè', 'prediction']],
  [/fp|bf|int/i, ['精度', 'jīng dù', 'precision']],
  [/amd|mi3/i, ['并行', 'bìng xíng', 'parallelism']],
  [/nvidia|gb|nvl|h100|b[23]00/i, fallback],
  [/throughput|吞吐|tok\/s/i, ['吞吐量', 'tūn tǔ liàng', 'throughput']],
  [/latency|ttft|延迟/i, ['延迟', 'yán chí', 'latency']],
  [/token|词元|tok/i, ['词元', 'cí yuán', 'token']],
  [/energy|joule|能耗|能量/i, ['能耗', 'néng hào', 'energy use']],
  [/cost|price|dollar|成本|\$/i, ['成本', 'chéng běn', 'cost']],
  [/concurr|并发/i, ['并发', 'bìng fā', 'concurrency']],
  [/interactiv|交互/i, ['交互', 'jiāo hù', 'interaction']],
  [/output|输出/i, ['输出', 'shū chū', 'output']],
  [/input|输入/i, ['输入', 'shū rù', 'input']],
  [/speed|tput|速度/i, ['速度', 'sù dù', 'speed']],
  [/median|中位/i, ['中位数', 'zhōng wèi shù', 'median']],
];
export function seriesLesson(r: KitchenRun, zh: boolean, metric = '', visit = 0) {
  const key = [r.hwKey, r.hw, r.framework, r.precision, metric].join(' ');
  const matches = words.filter(([test]) => test.test(key));
  const word = matches[visit % Math.max(1, matches.length)]?.[1] ?? fallback;
  return `${zh ? '学中文' : 'Learn Chinese'}: ${word.join(' · ')}`;
}
