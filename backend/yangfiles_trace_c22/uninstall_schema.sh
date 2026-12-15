#!/bin/bash

sysrepoctl -u gnb_vs_config
sysrepoctl -u gnb_cu_vs_config
sysrepoctl -u gnb_cell_cu_vs_config
sysrepoctl -u gnb_xnc_vs_config
sysrepoctl -u gnb_x2c_vs_config
sysrepoctl -u gnb_ngc_vs_config
sysrepoctl -u gnb_f1c_vs_config
sysrepoctl -u gnb_egtp_vs_config
sysrepoctl -u gnb_du_vs_config
sysrepoctl -u gnb_cell_du_vs_config
sysrepoctl -u gnb_sctp_vs_config
sysrepoctl -u gnb_log_vs_config
sysrepoctl -u _3gpp_nr_nrm
sysrepoctl -u _3gpp_common_managed_element
sysrepoctl -u _3gpp_common_managed_function
sysrepoctl -u _3gpp_common_ep_rp
sysrepoctl -u _3gpp_common_vs_data_container
sysrepoctl -u _3gpp_common_trace
sysrepoctl -u _3gpp_common_measurements
sysrepoctl -u _3gpp_common_fm
sysrepoctl -u _3gpp_common_top
sysrepoctl -u _3gpp_common_nrm_types

sysrepoctl -l

