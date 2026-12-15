#define _POSIX_C_SOURCE 200809L
#include <sysrepo.h>
#include <libyang/libyang.h>
#include <signal.h>
#include <sys/stat.h>
#include <unistd.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <spawn.h>
#include <sys/wait.h>
extern char **environ;
static volatile sig_atomic_t stopped = 0;
static void stop(int sig) { (void)sig; stopped = 1; }
static int data_cb(sr_session_ctx_t *session, uint32_t sub_id, const char *module,
 const char *path, const char *request, uint32_t id, struct lyd_node **parent, void *private_data) {
 (void)sub_id; (void)module; (void)path; (void)request; (void)id;
 const struct ly_ctx *ctx = sr_acquire_context(sr_session_get_connection(session));
 struct lyd_node *data = NULL;
 LY_ERR err = lyd_parse_data_path(ctx, (const char *)private_data, LYD_XML, LYD_PARSE_ONLY | LYD_PARSE_STRICT, 0, &data);
 sr_release_context(sr_session_get_connection(session));
 if (err) { lyd_free_all(data); return SR_ERR_OPERATION_FAILED; }
 *parent = data;
 return SR_ERR_OK;
}
static int pm_change(sr_session_ctx_t *session, uint32_t sub, const char *module, const char *path,
 sr_event_t event, uint32_t request, void *private_data) {
 (void)sub; (void)module; (void)path; (void)request; (void)private_data;
 if (event != SR_EV_CHANGE && event != SR_EV_DONE) return SR_ERR_OK;
 sr_data_t *data = NULL;
 int rc = sr_get_data(session, event == SR_EV_CHANGE ? "/_3gpp-common-managed-element:ManagedElement" : "/_3gpp-common-managed-element:ManagedElement/PerfMetricJob", 0, 0, 0, &data);
 if (rc) return rc;
 char *text = NULL;
 if (data && data->tree) lyd_print_mem(&text, data->tree, event == SR_EV_CHANGE ? LYD_JSON : LYD_XML, LYD_PRINT_WITHSIBLINGS | LYD_PRINT_SHRINK);
 if (event == SR_EV_CHANGE) {
   int pipes[2]; pid_t pid; int status = 0;
   if (pipe(pipes)) { sr_release_data(data); free(text); return SR_ERR_OPERATION_FAILED; }
   posix_spawn_file_actions_t actions; posix_spawn_file_actions_init(&actions);
   posix_spawn_file_actions_adddup2(&actions, pipes[0], 0);
   posix_spawn_file_actions_addclose(&actions, pipes[1]);
   posix_spawn_file_actions_addclose(&actions, pipes[0]);
   char *args[] = {"python", "/app/validate_jobs.py", NULL};
   rc = posix_spawnp(&pid, "python", &actions, NULL, args, environ);
   posix_spawn_file_actions_destroy(&actions); close(pipes[0]);
   const char *json = text ? text : "{}"; size_t length = strlen(json), offset = 0;
   if (!rc) while (offset < length) { ssize_t n = write(pipes[1], json + offset, length - offset); if (n <= 0) break; offset += (size_t)n; }
   close(pipes[1]); if (!rc) waitpid(pid, &status, 0);
   if (rc || !WIFEXITED(status) || WEXITSTATUS(status) || offset != length) {
     sr_session_set_error_message(session, "Unsupported PM Job: check id, counters, scope, granularity/reporting interval and FTP destination");
     rc = SR_ERR_VALIDATION_FAILED;
   }
 } else {
   FILE *file = fopen("/var/lib/o1/jobs.xml.tmp", "w");
   if (!file) rc = SR_ERR_OPERATION_FAILED;
   else {
     if (text) fputs(text, file);
     fflush(file); fsync(fileno(file)); fclose(file);
     if (rename("/var/lib/o1/jobs.xml.tmp", "/var/lib/o1/jobs.xml")) rc = SR_ERR_OPERATION_FAILED;
   }
 }
 free(text); sr_release_data(data); return rc;
}
static int delivery_change(sr_session_ctx_t *session, uint32_t sub, const char *module, const char *path,
 sr_event_t event, uint32_t request, void *private_data) {
 (void)sub; (void)module; (void)path; (void)request; (void)private_data;
 if (event != SR_EV_DONE) return SR_ERR_OK;
 sr_data_t *data = NULL;
 int rc = sr_get_data(session, "/_3gpp_nr_nrm:ME/airan-smo-pm:SMO", 0, 0, 0, &data);
 if (rc) return rc;
 char *text = NULL;
 if (data && data->tree) lyd_print_mem(&text, data->tree, LYD_XML, LYD_PRINT_WITHSIBLINGS);
 FILE *file = fopen("/var/lib/o1/pm-control.xml.tmp", "w");
 if (!file) rc = SR_ERR_OPERATION_FAILED;
 else {
   fputs(text ? text : "<ME xmlns=\"urn:3gpp:tsg:sa5:nrm:ngran\"/>", file);
   fflush(file); fsync(fileno(file)); fclose(file);
   if (rename("/var/lib/o1/pm-control.xml.tmp", "/var/lib/o1/pm-control.xml")) rc = SR_ERR_OPERATION_FAILED;
   else { puts("NETCONF PMControl committed (credentials hidden)"); fflush(stdout); }
 }
 free(text); sr_release_data(data); return rc;
}
static int oran_change(sr_session_ctx_t *session, uint32_t sub, const char *module, const char *path,
 sr_event_t event, uint32_t request, void *private_data) {
 (void)sub; (void)module; (void)path; (void)request; (void)private_data;
 if (event != SR_EV_CHANGE && event != SR_EV_DONE) return SR_ERR_OK;
 sr_data_t *data = NULL;
 int rc = sr_get_data(session, "/o-ran-performance-management:performance-measurement-objects", 0, 0, 0, &data);
 if (rc) return rc;
 char *text = NULL;
 if (data && data->tree) lyd_print_mem(&text, data->tree, event == SR_EV_CHANGE ? LYD_JSON : LYD_XML, LYD_PRINT_WITHSIBLINGS);
 if (event == SR_EV_CHANGE) {
   int pipes[2]; pid_t pid; int status = 0;
   if (pipe(pipes)) { sr_release_data(data); free(text); return SR_ERR_OPERATION_FAILED; }
   posix_spawn_file_actions_t actions; posix_spawn_file_actions_init(&actions);
   posix_spawn_file_actions_adddup2(&actions, pipes[0], 0);
   posix_spawn_file_actions_addclose(&actions, pipes[1]); posix_spawn_file_actions_addclose(&actions, pipes[0]);
   char *args[] = {"python", "/app/oran_pm.py", "validate", NULL};
   rc = posix_spawnp(&pid, "python", &actions, NULL, args, environ);
   posix_spawn_file_actions_destroy(&actions); close(pipes[0]);
   const char *json = text ? text : "{}"; size_t length = strlen(json), offset = 0;
   if (!rc) while (offset < length) { ssize_t n = write(pipes[1], json + offset, length - offset); if (n <= 0) break; offset += (size_t)n; }
   close(pipes[1]); if (!rc) waitpid(pid, &status, 0);
   if (rc || !WIFEXITED(status) || WEXITSTATUS(status) || offset != length) {
     sr_session_set_error_message(session, "Unsupported O-RAN PM configuration: verify SFTP URI/password, nonzero enabled upload interval, supported simulation metrics; physical O-RU counters are not implemented");
     rc = SR_ERR_VALIDATION_FAILED;
   }
 } else {
   FILE *file = fopen("/var/lib/o1/oran-pm.xml.tmp", "w");
   if (!file) rc = SR_ERR_OPERATION_FAILED;
   else {
     fputs(text ? text : "<performance-measurement-objects xmlns=\"urn:o-ran:performance-management:1.0\"/>", file);
     fflush(file); fsync(fileno(file)); fclose(file);
     if (rename("/var/lib/o1/oran-pm.xml.tmp", "/var/lib/o1/oran-pm.xml")) rc = SR_ERR_OPERATION_FAILED;
     else { puts("NETCONF O-RAN PM committed (credentials hidden)"); fflush(stdout); }
   }
 }
 free(text); sr_release_data(data); return rc;
}
static void send_oran_notification(sr_conn_ctx_t *conn, sr_session_ctx_t *session) {
 static struct timespec last = {0, 0}; struct stat info;
 const char *path = "/run/o1/oran-notification.xml";
 if (stat(path, &info) || (info.st_mtim.tv_sec == last.tv_sec && info.st_mtim.tv_nsec == last.tv_nsec)) return;
 struct ly_in *input = NULL; struct lyd_node *tree = NULL, *op = NULL;
 const struct ly_ctx *ctx = sr_acquire_context(conn);
 LY_ERR err = ly_in_new_filepath(path, 0, &input);
 if (!err) err = lyd_parse_op(ctx, NULL, input, LYD_XML, LYD_TYPE_NOTIF_YANG, &tree, &op);
 ly_in_free(input, 0); sr_release_context(conn);
 int rc = err ? SR_ERR_OPERATION_FAILED : sr_notif_send_tree(session, op, 1000, 0);
 if (rc) fprintf(stderr, "O-RAN PM notification failed: %s\n", sr_strerror(rc));
 else { puts("O-RAN PM measurement-result-stats emitted"); fflush(stdout); last = info.st_mtim; }
 if (tree) lyd_free_all(tree); else lyd_free_all(op);
}
static void session_started(sr_session_ctx_t *session, uint32_t sub, sr_ev_notif_type_t type,
 const char *xpath, const sr_val_t *values, size_t count, struct timespec *timestamp, void *private_data) {
 (void)session; (void)sub; (void)xpath; (void)values; (void)count; (void)timestamp; (void)private_data;
 if (type != SR_EV_NOTIF_REALTIME) return;
 FILE *file = fopen("/var/lib/o1/netconf-connected", "w");
 if (file) { fputs("connected", file); fclose(file); }
 puts("NETCONF session established; PM SFTP delivery enabled"); fflush(stdout);
}
int main(void) {
 umask(0077);
 sr_conn_ctx_t *conn = NULL; sr_session_ctx_t *session = NULL; sr_subscription_ctx_t *subscription = NULL;
 sr_log_stderr(SR_LL_WRN);
 signal(SIGPIPE, SIG_IGN);
 int rc = sr_connect(0, &conn);
 if (!rc) rc = sr_session_start(conn, SR_DS_RUNNING, &session);
 if (!rc) rc = sr_oper_get_subscribe(session, "airan-o1", "/airan-o1:network-element", data_cb, "/run/o1/state.xml", 0, &subscription);
 if (!rc) rc = sr_oper_get_subscribe(session, "_3gpp-common-managed-element", "/_3gpp-common-managed-element:ManagedElement",
     data_cb, "/run/o1/nrm.xml", 0, &subscription);
 if (!rc) rc = sr_oper_get_subscribe(session, "_3gpp_nr_nrm", "/_3gpp_nr_nrm:ME",
     data_cb, "/run/o1/smo.xml", 0, &subscription);
 if (!rc) rc = sr_module_change_subscribe(session, "_3gpp-common-managed-element", NULL, pm_change, NULL, 0, 0, &subscription);
 if (!rc) rc = sr_module_change_subscribe(session, "_3gpp_nr_nrm", "/_3gpp_nr_nrm:ME/airan-smo-pm:SMO", delivery_change, NULL, 0, 0, &subscription);
 if (!rc) rc = sr_oper_get_subscribe(session, "o-ran-performance-management", "/o-ran-performance-management:performance-measurement-objects",
     data_cb, "/run/o1/oran-state.xml", 0, &subscription);
 if (!rc) rc = sr_module_change_subscribe(session, "o-ran-performance-management", NULL, oran_change, NULL, 0, 0, &subscription);
 if (!rc) rc = sr_notif_subscribe(session, "ietf-netconf-notifications", "/ietf-netconf-notifications:netconf-session-start",
     NULL, NULL, session_started, NULL, 0, &subscription);
 if (rc) { fprintf(stderr, "O1 YANG subscription failed: %s\n", sr_strerror(rc)); sr_disconnect(conn); return 1; }
 signal(SIGTERM, stop); signal(SIGINT, stop);
 puts("O1 YANG operational provider ready"); fflush(stdout);
 while (!stopped) { send_oran_notification(conn, session); sleep(1); }
 sr_unsubscribe(subscription); sr_disconnect(conn); return 0;
}
