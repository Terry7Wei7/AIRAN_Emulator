#!/bin/bash

# import to "running" (default) Datastore
#sysrepocfg   --import=oam_sysrepo_cu.xml
#sysrepocfg   --edit=oam_sysrepo_du_mu1_1cell.xml

# import to "startup" Datastore [persistent]
sysrepocfg -d "startup" --edit=clean_oam_sysrepo.xml
sysrepocfg -C "startup"

sysrepocfg -d "startup" --edit=oam_sysrepo_cu_gnb2.xml
sysrepocfg -d "startup" --edit=oam_sysrepo_du_gnb2.xml
# copy from "startup" to "running" Datastore (for the first time import)
sysrepocfg -C "startup"


