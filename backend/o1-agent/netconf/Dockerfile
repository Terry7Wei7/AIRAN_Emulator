FROM python:3.12-slim-bookworm AS builder
RUN apt-get update && apt-get install -y --no-install-recommends build-essential cmake git pkg-config libpcre2-dev libssh-dev libssl-dev libcurl4-openssl-dev && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN git clone --depth 1 --branch v2.1.148 https://github.com/CESNET/libyang.git && cmake -S libyang -B libyang/build -DCMAKE_BUILD_TYPE=Release -DENABLE_TESTS=OFF && cmake --build libyang/build -j2 && cmake --install libyang/build && ldconfig
RUN git clone --depth 1 --branch v2.2.150 https://github.com/sysrepo/sysrepo.git && cmake -S sysrepo -B sysrepo/build -DCMAKE_BUILD_TYPE=Release -DENABLE_TESTS=OFF -DREPOSITORY_LOC=/etc/sysrepo && cmake --build sysrepo/build -j2 && cmake --install sysrepo/build && ldconfig
RUN git clone --depth 1 --branch v2.1.37 https://github.com/CESNET/libnetconf2.git && cmake -S libnetconf2 -B libnetconf2/build -DCMAKE_BUILD_TYPE=Release -DENABLE_TESTS=OFF && cmake --build libnetconf2/build -j2 && cmake --install libnetconf2/build && ldconfig
RUN git clone --depth 1 --branch v2.1.71 https://github.com/CESNET/netopeer2.git && cmake -S netopeer2 -B netopeer2/build -DCMAKE_BUILD_TYPE=Release -DENABLE_TESTS=OFF -DBUILD_CLI=OFF -DINSTALL_MODULES=OFF -DGENERATE_HOSTKEY=OFF -DMERGE_LISTEN_CONFIG=OFF && cmake --build netopeer2/build -j2 && cmake --install netopeer2/build && ldconfig
COPY netconf/oper_provider.c /src/oper_provider.c
RUN cc -Wall -Wextra -O2 oper_provider.c -o /usr/local/bin/airan-oper-provider $(pkg-config --cflags --libs sysrepo libyang)

FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libpcre2-8-0 libssh-4 libssl3 libcurl4 openssl passwd libxml2-utils && rm -rf /var/lib/apt/lists/*
COPY --from=builder /usr/local/ /usr/local/
RUN ldconfig && pip install --no-cache-dir PyMySQL==1.1.1 cryptography==44.0.3 pyftpdlib==2.0.1 paramiko==3.5.1
WORKDIR /app
COPY oran_pm.py sftp_delivery.py ftp_server.py agent.py pm.py pm_time.py pm_phase_one.py pm_phase_two.py pm_jobs.py validate_jobs.py pmcounter.csv ./
COPY pegatron.py pegatron-counters.json /app/
COPY netconf/ /app/netconf/
RUN python -c "import hashlib,json,pathlib; p=pathlib.Path('/app/netconf/3gpp-rel17'); m=json.loads((p/'SOURCE.json').read_text()); assert all(hashlib.sha256((p/n).read_bytes()).hexdigest()==h for n,h in m['sha256'].items())"
RUN yanglint -p /app/netconf/3gpp-rel17 /app/netconf/3gpp-rel17/_3gpp-common-managed-element.yang /app/netconf/3gpp-rel17/_3gpp-nr-nrm-gnbdufunction.yang /app/netconf/3gpp-rel17/_3gpp-nr-nrm-nrcelldu.yang /app/netconf/airan-3gpp-profile.yang /app/netconf/airan-3gpp-pm.yang
RUN python /app/netconf/validate_nrm.py
RUN PYTHONPATH=/app:/app/netconf python /app/netconf/validate_smo.py
RUN PYTHONPATH=/app python /app/netconf/validate_pm.py
ENV PYTHONUNBUFFERED=1
EXPOSE 8080 830
CMD ["python", "netconf/launcher.py"]

RUN yanglint -p /app/netconf/oran-pm /app/netconf/oran-pm/o-ran-performance-management.yang /app/netconf/airan-oran-pm.yang

