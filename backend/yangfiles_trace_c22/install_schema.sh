#!/bin/bash

# import yang module (3gpp)
sysrepoctl -i _3gpp_common_nrm_types.yang
sysrepoctl -i _3gpp_common_top.yang
sysrepoctl -i _3gpp_common_fm.yang
sysrepoctl -i _3gpp_common_measurements.yang
sysrepoctl -i _3gpp_common_trace.yang
sysrepoctl -i _3gpp_common_vs_data_container.yang
sysrepoctl -i _3gpp_common_ep_rp.yang
sysrepoctl -i _3gpp_common_managed_function.yang
sysrepoctl -i _3gpp_common_managed_element.yang
sysrepoctl -i _3gpp_nr_nrm.yang -s ./

# import yang module (vender specific)
sysrepoctl -i gnb_log_vs_config.yang
sysrepoctl -i gnb_sctp_vs_config.yang
sysrepoctl -i gnb_cell_du_vs_config.yang
sysrepoctl -i gnb_du_vs_config.yang
sysrepoctl -i gnb_egtp_vs_config.yang
sysrepoctl -i gnb_f1c_vs_config.yang
sysrepoctl -i gnb_ngc_vs_config.yang
sysrepoctl -i gnb_x2c_vs_config.yang
sysrepoctl -i gnb_xnc_vs_config.yang
sysrepoctl -i gnb_cell_cu_vs_config.yang -s ./
sysrepoctl -i gnb_cu_vs_config.yang
sysrepoctl -i gnb_vs_config.yang

sysrepoctl -l

