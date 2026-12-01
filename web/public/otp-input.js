// 로그인 인증번호 8칸(1칸 = 숫자 1개). 붙여넣기·자동 채우기로 여러 숫자가 한 칸에 들어오면 그 칸부터 차례로 나눠 넣는다.
// 실제로 보내는 값은 숨은 #code에 8칸을 이어 붙여 둔다.
export function mountOtp(boxes, hidden) {
  const sync = () => {
    hidden.value = boxes.map((box) => box.value).join("");
  };
  const fill = (start, text) => {
    const digits = String(text)
      .replace(/\D/g, "")
      .slice(0, boxes.length - start);
    digits.split("").forEach((digit, offset) => {
      boxes[start + offset].value = digit;
    });
    sync();
    const next = boxes.find((box, index) => index >= start && !box.value);
    (next ?? boxes[Math.min(start + digits.length, boxes.length) - 1]).focus();
    return digits.length;
  };
  boxes.forEach((box, index) => {
    box.addEventListener("input", () => {
      const digits = box.value.replace(/\D/g, "");
      box.value = "";
      if (digits) fill(index, digits);
      else sync();
    });
    box.addEventListener("paste", (event) => {
      const text = event.clipboardData?.getData("text") ?? "";
      if (!/\d/.test(text)) return;
      event.preventDefault();
      const digits = text.replace(/\D/g, "");
      // 8자리를 통째로 붙여 넣으면 어느 칸에서든 첫 칸부터 채운다
      fill(digits.length >= boxes.length ? 0 : index, digits);
    });
    box.addEventListener("keydown", (event) => {
      if (event.key === "Backspace" && !box.value && index > 0) {
        event.preventDefault();
        boxes[index - 1].value = "";
        boxes[index - 1].focus();
        sync();
      } else if (event.key === "ArrowLeft" && index > 0) {
        event.preventDefault();
        boxes[index - 1].focus();
      } else if (event.key === "ArrowRight" && index < boxes.length - 1) {
        event.preventDefault();
        boxes[index + 1].focus();
      }
    });
    box.addEventListener("focus", () => box.select());
  });
  return {
    clear() {
      for (const box of boxes) box.value = "";
      sync();
    },
    focus() {
      (boxes.find((box) => !box.value) ?? boxes[0]).focus();
    },
  };
}
