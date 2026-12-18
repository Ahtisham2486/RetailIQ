FROM mongo:7
COPY replica-entrypoint.sh /usr/local/bin/retailiq-replica-entrypoint.sh
RUN chmod 755 /usr/local/bin/retailiq-replica-entrypoint.sh
ENTRYPOINT ["/usr/local/bin/retailiq-replica-entrypoint.sh"]
CMD ["mongod", "--replSet", "rs0", "--bind_ip_all"]
