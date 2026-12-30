export function normalizeDigits(value = "") {
  return String(value)
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/٫/g, ".")
    .replace(/٬/g, "");
}

export function parseNumber(value) {
  const normalized = normalizeDigits(value).trim().replace(/,/g, ".");
  if (!normalized || !/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

export function formatNumber(value, digits = 2) {
  if (!Number.isFinite(Number(value))) return "—";
  return new Intl.NumberFormat("fa-IR", { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(Number(value));
}

export function calculateGpa(items) {
  if (!Array.isArray(items) || items.length === 0) throw new Error("حداقل یک درس وارد کن.");
  let weighted = 0;
  let units = 0;
  for (const item of items) {
    const grade = Number(item.grade);
    const unit = Number(item.units);
    if (!Number.isFinite(grade) || grade < 0 || grade > 20) throw new Error("نمره هر درس باید بین ۰ تا ۲۰ باشد.");
    if (!Number.isFinite(unit) || unit <= 0 || unit > 30) throw new Error("تعداد واحد باید بیشتر از صفر و حداکثر ۳۰ باشد.");
    weighted += grade * unit;
    units += unit;
  }
  return { gpa: weighted / units, units };
}

export function calculateRequiredScore({ current, currentWeight, target, totalWeight = 100 }) {
  const values = [current, currentWeight, target, totalWeight].map(Number);
  if (values.some((n) => !Number.isFinite(n))) throw new Error("مقادیر واردشده معتبر نیستند.");
  const [earned, weight, goal, total] = values;
  if (weight <= 0 || total <= weight || total > 100 || weight > 100) throw new Error("وزن فعلی و وزن کل را درست وارد کن.");
  if (goal < 0 || goal > 20 || earned < 0 || earned > 20) throw new Error("نمره‌ها باید بین ۰ تا ۲۰ باشند.");
  const remainingWeight = total - weight;
  const rawRequired = (goal * total - earned * weight) / remainingWeight;
  return { required: Math.max(0, rawRequired), remainingWeight, possible: rawRequired <= 20, alreadyAchieved: rawRequired <= 0 };
}

export function textStatistics(text = "") {
  const source = String(text);
  const trimmed = source.trim();
  const words = trimmed ? (trimmed.match(/[\p{L}\p{N}]+(?:['’\-ـ][\p{L}\p{N}]+)*/gu) ?? []).length : 0;
  return {
    characters: Array.from(source).length,
    charactersNoSpaces: Array.from(source.replace(/\s/gu, "")).length,
    words,
    lines: source.length ? source.split(/\r\n|\r|\n/).length : 0
  };
}

export function calculateCumulativeGpa({ previousGpa, previousUnits, currentCourses }) {
  const priorGpa = Number(previousGpa);
  const priorUnits = Number(previousUnits);
  if (!Number.isFinite(priorGpa) || priorGpa < 0 || priorGpa > 20) throw new Error("معدل قبلی باید بین ۰ تا ۲۰ باشد.");
  if (!Number.isFinite(priorUnits) || priorUnits < 0 || priorUnits > 300) throw new Error("تعداد واحدهای قبلی باید بین ۰ تا ۳۰۰ باشد.");
  if (priorUnits === 0) return calculateGpa(currentCourses);
  if (!Array.isArray(currentCourses) || currentCourses.length === 0) throw new Error("درس‌های ترم جاری را وارد کن.");
  const current = calculateGpa(currentCourses);
  const totalUnits = priorUnits + current.units;
  return { gpa: (priorGpa * priorUnits + current.gpa * current.units) / totalUnits, units: totalUnits };
}

export function calculateRequiredFutureGpa({ currentGpa, completedUnits, targetGpa, futureUnits }) {
  const values = [currentGpa, completedUnits, targetGpa, futureUnits].map(Number);
  if (values.some((value) => !Number.isFinite(value))) throw new Error("مقادیر واردشده معتبر نیستند.");
  const [current, completed, target, future] = values;
  if (current < 0 || current > 20 || target < 0 || target > 20) throw new Error("معدل فعلی و معدل هدف باید بین ۰ تا ۲۰ باشند.");
  if (!Number.isInteger(completed) || completed < 0 || completed > 300) throw new Error("واحدهای گذرانده باید عدد صحیح بین ۰ تا ۳۰۰ باشند.");
  if (!Number.isInteger(future) || future <= 0 || future > 300) throw new Error("واحدهای باقی‌مانده باید عدد صحیح بین ۱ تا ۳۰۰ باشند.");
  const required = (target * (completed + future) - current * completed) / future;
  return { required: Math.max(0, required), possible: required <= 20, alreadyAchieved: required <= 0, projectedUnits: completed + future };
}

export function allocateStudyPlan(totalMinutes, tasks, minimumMinutes = 15) {
  const total = Number(totalMinutes);
  if (!Number.isInteger(total) || total <= 0) throw new Error("زمان مطالعه باید عدد صحیح و بیشتر از صفر باشد.");
  if (!Array.isArray(tasks) || tasks.length === 0) throw new Error("حداقل یک درس یا کار وارد کن.");
  if (!Number.isInteger(minimumMinutes) || minimumMinutes < 1) throw new Error("حداقل زمان هر بخش معتبر نیست.");
  if (total < tasks.length * minimumMinutes) {
    throw new Error("برای هر مورد حداقل ۱۵ دقیقه لازم است؛ تعداد موارد را کمتر کن یا زمان بیشتری بده.");
  }
  const normalized = tasks.map((item) => {
    const task = String(item.task ?? "").trim();
    if (!task) throw new Error("عنوان درس یا کار نمی‌تواند خالی باشد.");
    return { task, weight: item.priority ? 1.5 : 1 };
  });
  const remaining = total - normalized.length * minimumMinutes;
  const totalWeight = normalized.reduce((sum, item) => sum + item.weight, 0);
  const raw = normalized.map((item) => remaining * item.weight / totalWeight);
  const minutes = raw.map((value) => minimumMinutes + Math.floor(value));
  const leftover = total - minutes.reduce((sum, value) => sum + value, 0);
  const order = raw.map((value, index) => ({ index, fraction: value - Math.floor(value) })).sort((a, b) => b.fraction - a.fraction);
  for (let i = 0; i < leftover; i++) minutes[order[i].index] += 1;
  return normalized.map((item, index) => ({ task: item.task, minutes: minutes[index], priority: item.weight > 1 }));
}
