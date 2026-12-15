export function stripUeService(ue) {
  const clean = { ...ue };
  delete clean.service_type;
  delete clean.serviceType;
  return clean;
}
