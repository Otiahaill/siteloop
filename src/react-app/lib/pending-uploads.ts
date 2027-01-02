let pending = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function beginUpload() {
  pending += 1;
  emit();
}

export function endUpload() {
  pending = Math.max(0, pending - 1);
  emit();
}

export function pendingUploadCount() {
  return pending;
}

export function subscribePendingUploads(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
