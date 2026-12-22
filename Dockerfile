FROM node:24-alpine
WORKDIR /app
RUN npm install --omit=dev --no-audit --no-fund --no-save @aws-sdk/client-sesv2@3.1154.0 @aws-sdk/client-s3@3.1154.0 web-push@3.6.7 mysql2@3.15.3
COPY --chown=node:node account-wallet.mjs attendance-attempts.mjs attendance-summary-mail.mjs server.mjs password-recovery.mjs runtime-mode.mjs monthly-employee-mail.mjs attendance-reminders.mjs loans.mjs payroll.mjs company-credentials.mjs employee-page.mjs admin-auth.mjs storage.mjs mysql-storage.mjs stored-files.mjs mysql-us-east-1-bundle.pem push.mjs document-suggestions.mjs recruitment.mjs recruitment-contact-merge.mjs recruitment-column-suggestions.mjs recruitment-application-forms.mjs ./
COPY --chown=node:node ops/mysql-lightsail-bridge.mjs ./ops/
COPY --chown=node:node manager-request-page.mjs ota.mjs ./
COPY --chown=node:node ota ./ota
COPY --chown=node:node public ./public
RUN chown node:node /app
USER node
ENV DAWAMAK_HOST=0.0.0.0 PORT=8080
EXPOSE 8080
CMD ["node", "server.mjs"]
