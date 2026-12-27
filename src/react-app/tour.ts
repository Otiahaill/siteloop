const TOUR_KEY = "siteledger-start-tour";

export function requestProductTour() {
  sessionStorage.setItem(TOUR_KEY, "1");
}

export function consumeProductTourRequest() {
  const pending = sessionStorage.getItem(TOUR_KEY) === "1";
  if (pending) sessionStorage.removeItem(TOUR_KEY);
  return pending;
}

export function peekProductTourRequest() {
  return sessionStorage.getItem(TOUR_KEY) === "1";
}
