{{- define "opspulse.labels" -}}
app.kubernetes.io/name: opspulse
app.kubernetes.io/instance: {{ .Release.Name | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service | quote }}
{{- end }}
