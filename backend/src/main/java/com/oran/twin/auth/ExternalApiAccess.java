package com.oran.twin.auth;
import jakarta.servlet.http.HttpServletRequest;
/** Deliberate, method-specific anonymous integration contract. */
public final class ExternalApiAccess {
 private ExternalApiAccess() {}
 public static boolean isPublic(HttpServletRequest r) {
  String p=r.getServletPath(); if(p.isEmpty()) p=r.getRequestURI().substring(r.getContextPath().length());
  return switch(r.getMethod()) {
   case "PUT" -> p.matches("/api/simulation-state/[0-9]+");
   case "POST" -> java.util.Set.of("/update","/irm/updatePmFtpInfoByComp","/api/o1/pm/config","/api/telemetry/upload").contains(p);
   case "GET" -> p.matches("/RU[0-9]+") || p.matches("/api/simulation-runtime(?:/[0-9]+(?:/ues)?)?")
      || p.matches("/api/scenes(?:/[0-9]+)?") || p.matches("/api/telemetry/(?:latest|history|[0-9]+)");
   default -> false;
  };
 }
}
