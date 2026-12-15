#!/usr/bin/env bash

NP2_MODULE_DIR=.
NP2_MODULE_PERMS=600
if [ -z "$NP2_MODULE_DIR" -o -z "$NP2_MODULE_PERMS" ]; then
    echo "require env config"
    exit 1
fi

# optional env variable override
if [ -n "$SYSREPOCTL_EXECUTABLE" ]; then
    SYSREPOCTL="$SYSREPOCTL_EXECUTABLE"
# avoid problems with sudo PATH
elif [ `id -u` -eq 0 ]; then
    SYSREPOCTL=`su -c 'which sysrepoctl' -l $USER`
else
    SYSREPOCTL=`which sysrepoctl`
fi
MODDIR=${DESTDIR}${NP2_MODULE_DIR}
PERMS=${NP2_MODULE_PERMS}
OWNER=${NP2_MODULE_OWNER}
GROUP=${NP2_MODULE_GROUP}

# array of modules to install
MODULES=(
"ietf-interfaces"
"iana-hardware"
"ietf-hardware"
"iana-if-type"
"ietf-ip"
"o-ran-interfaces"
"o-ran-transceiver"
"o-ran-hardware"
"o-ran-fan"
"o-ran-supervision"
"o-ran-file-management"
"o-ran-software-management"
"o-ran-operations"
"o-ran-sync"
"o-ran-delay-management"
"o-ran-compression-factors"
"o-ran-module-cap"
"o-ran-processing-element"
"o-ran-lbm"
"o-ran-performance-management"
"o-ran-uplane-conf"
"o-ran-fm-multiran"
"_3gpp_common_nrm_types"
"_3gpp_common_top"
"_3gpp_common_fm"
"_3gpp_common_measurements"
"_3gpp_common_trace"
"_3gpp_common_vs_data_container"
"_3gpp_common_ep_rp"
"_3gpp_common_subscription_control"
"_3gpp_common_managed_element"
"_3gpp_common_managed_function"
"_3gpp_nr_nrm"
"gnb_log_vs_config"
"gnb_sctp_vs_config"
"gnb_egtp_vs_config"
"gnb_x2c_vs_config"
"gnb_xnc_vs_config"
"gnb_f1c_vs_config"
"gnb_ngc_vs_config"
"gnb_cell_cu_vs_config"
"gnb_cell_du_vs_config"
"gnb_cu_vs_config"
"gnb_du_vs_config"
"gnb_vs_config"
"itri-nr-smo"
"itri-software-management"
"reign-o1-fm"
"reign-o1-tm"
"reign-altran-o1-cm-multiran"
"reign-altran-o1-pm-multiran"
"reign-altran-o1-subscription-control"
"reign-ems-multiran"
)

# functions
INSTALL_MODULE() {
    CMD="'$SYSREPOCTL' -a -i $MODDIR/$1 -s '$MODDIR' -p '$PERMS' -v3"
    if [ ! -z ${OWNER} ]; then
        CMD="$CMD -o '$OWNER'"
    fi
    if [ ! -z ${GROUP} ]; then
        CMD="$CMD -g '$GROUP'"
    fi
    eval $CMD
    local rc=$?
    if [ $rc -ne 0 ]; then
        exit $rc
    fi
}

# get current modules
SCTL_MODULES=`$SYSREPOCTL -l`

for i in "${MODULES[@]}"; do
    SCTL_MODULE=`echo "$SCTL_MODULES" | grep "^$i \+|[^|]*| I"`
    if [ -z "$SCTL_MODULE" ]; then
        # install module with all its features
        echo "$i not installed"
        INSTALL_MODULE "$i.yang"
        continue
    else
        echo "$i installed"
    fi
done
