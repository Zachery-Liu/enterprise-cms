<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { ElAlert, ElButton, ElCard, ElCheckbox, ElCheckboxGroup, ElDialog, ElForm, ElFormItem, ElInputNumber, ElMessage, ElTabPane, ElTable, ElTableColumn, ElTabs, ElTag } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import { can, errorText, request, StaleResponse } from '../api';
import type { DirectoryEntry } from '../system';

const emit = defineEmits<{ 'permissions-changed': [] }>();
const canListRoles = computed(() => can('cms:role:assign'));
const canManage = computed(() => can('cms:permission:manage'));
const tab = ref(canListRoles.value ? 'roles' : 'permissions');
const roles = shallowRef<DirectoryEntry[]>([]);
const catalog = shallowRef<DirectoryEntry[]>([]);
const roleError = ref('');
const catalogError = ref('');
const rolesLoading = ref(false);
const catalogLoading = ref(false);
const roleId = ref<number>();
const target = shallowRef<{ id: number; name: string }>();
const choices = shallowRef<DirectoryEntry[]>([]);
const selected = ref<number[]>([]);
const editorError = ref('');
const editorLoading = ref(false);
const editorReady = ref(false);
const saving = ref(false);

async function loadRoles() {
  if (!canListRoles.value || rolesLoading.value) return;
  rolesLoading.value = true;
  roleError.value = '';
  try { roles.value = await request<DirectoryEntry[]>('roles'); }
  catch (failure) {
    roles.value = [];
    if (!(failure instanceof StaleResponse)) roleError.value = errorText(failure);
  } finally { rolesLoading.value = false; }
}

async function loadCatalog() {
  if (!canManage.value || catalogLoading.value) return;
  catalogLoading.value = true;
  catalogError.value = '';
  try { catalog.value = await request<DirectoryEntry[]>('permissions'); }
  catch (failure) {
    catalog.value = [];
    if (!(failure instanceof StaleResponse)) catalogError.value = errorText(failure);
  } finally { catalogLoading.value = false; }
}

watch(canListRoles, allowed => {
  if (allowed) void loadRoles();
  else {
    roles.value = [];
    tab.value = 'permissions';
  }
}, { immediate: true });
watch(canManage, allowed => {
  if (allowed) void loadCatalog();
  else {
    catalog.value = [];
    target.value = undefined;
    tab.value = 'roles';
  }
}, { immediate: true });

async function openPermissions(role?: { id: number; name: string }) {
  if (!role || !canManage.value || target.value) return;
  target.value = role;
  choices.value = [];
  selected.value = [];
  editorError.value = '';
  editorReady.value = false;
  editorLoading.value = true;
  try {
    const [available, assigned] = await Promise.all([
      request<DirectoryEntry[]>('permissions'),
      request<DirectoryEntry[]>(`roles/${role.id}/permissions`)
    ]);
    if (target.value !== role) return;
    choices.value = available.filter(permission => permission.status === 'ENABLED');
    selected.value = assigned.map(permission => permission.id);
    const ids = new Set(choices.value.map(permission => permission.id));
    if (selected.value.some(id => !ids.has(id))) {
      editorError.value = '权限目录已变化。请关闭后重新打开配置。';
      return;
    }
    editorReady.value = true;
  } catch (failure) {
    if (target.value === role && !(failure instanceof StaleResponse)) editorError.value = errorText(failure);
  } finally {
    if (target.value === role) editorLoading.value = false;
  }
}

function openPermissionsById() {
  if (roleId.value) void openPermissions({ id: roleId.value, name: `角色 #${roleId.value}` });
}

function closePermissions() {
  if (!saving.value) target.value = undefined;
}

async function savePermissions() {
  const role = target.value;
  if (!role || !canManage.value || !editorReady.value || saving.value) return;
  saving.value = true;
  editorError.value = '';
  try {
    await request(`roles/${role.id}/permissions`, { method: 'PUT', body: { permissionIds: selected.value } });
    target.value = undefined;
    ElMessage.success('角色权限已更新');
    emit('permissions-changed');
  } catch (failure) {
    if (!(failure instanceof StaleResponse)) editorError.value = errorText(failure);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section>
    <header class="admin-page-heading"><h1>角色权限</h1></header>
    <el-card shadow="never" class="admin-panel">
      <el-tabs v-model="tab">
        <el-tab-pane v-if="canListRoles" label="角色目录" name="roles">
          <el-alert v-if="roleError" :title="roleError" type="error" show-icon :closable="false" class="page-alert" />
          <div class="table-tools"><el-button :icon="Refresh" :loading="rolesLoading" @click="loadRoles">刷新角色</el-button></div>
          <el-table :data="roles" row-key="id" border stripe :empty-text="rolesLoading ? '正在加载角色…' : '没有可查看的角色'">
            <el-table-column prop="name" label="角色名称" min-width="150" />
            <el-table-column prop="code" label="角色编码" min-width="150" />
            <el-table-column prop="description" label="描述" min-width="220" />
            <el-table-column label="状态" width="90">
              <template #default="{ row }"><el-tag :type="row.status === 'ENABLED' ? 'success' : 'info'">{{ row.status === 'ENABLED' ? '启用' : '停用' }}</el-tag></template>
            </el-table-column>
            <!-- @vue-generic {DirectoryEntry} -->
            <el-table-column v-if="canManage" label="操作" width="120">
              <template #default="{ row }"><el-button link type="primary" :disabled="row.status !== 'ENABLED'" @click="openPermissions(row)">配置权限</el-button></template>
            </el-table-column>
          </el-table>
        </el-tab-pane>
        <el-tab-pane v-if="canManage" label="权限目录" name="permissions">
          <el-alert v-if="catalogError" :title="catalogError" type="error" show-icon :closable="false" class="page-alert" />
          <el-form v-if="!canListRoles" inline @submit.prevent="openPermissionsById">
            <el-form-item label="角色 ID"><el-input-number v-model="roleId" aria-label="角色 ID" :controls="false" :min="1" :max="Number.MAX_SAFE_INTEGER" :precision="0" /></el-form-item>
            <el-form-item><el-button native-type="submit" type="primary" :disabled="!roleId">配置权限</el-button></el-form-item>
          </el-form>
          <div class="table-tools"><el-button :icon="Refresh" :loading="catalogLoading" @click="loadCatalog">刷新权限</el-button></div>
          <el-table :data="catalog" row-key="id" border stripe :empty-text="catalogLoading ? '正在加载权限…' : '没有可查看的权限'">
            <el-table-column prop="name" label="权限名称" min-width="150" />
            <el-table-column prop="code" label="权限编码" min-width="210" />
            <el-table-column prop="description" label="描述" min-width="220" />
            <el-table-column label="状态" width="90">
              <template #default="{ row }"><el-tag :type="row.status === 'ENABLED' ? 'success' : 'info'">{{ row.status === 'ENABLED' ? '启用' : '停用' }}</el-tag></template>
            </el-table-column>
          </el-table>
        </el-tab-pane>
      </el-tabs>
    </el-card>

    <el-dialog :model-value="Boolean(target)" title="配置权限" width="640px" :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving" @update:model-value="closePermissions">
      <p v-if="target">{{ target.name }}</p>
      <el-alert v-if="editorError" :title="editorError" type="error" show-icon :closable="false" class="page-alert" />
      <p v-if="editorLoading" role="status">正在加载角色权限…</p>
      <template v-else-if="editorReady">
        <p>已选 {{ selected.length }} 项。保存将替换此角色的权限。</p>
        <el-checkbox-group v-model="selected" class="system-checklist" aria-label="选择角色权限" :disabled="saving">
          <el-checkbox v-for="item in choices" :key="item.id" :value="item.id">
            {{ item.name }} <code>{{ item.code }}</code>
          </el-checkbox>
        </el-checkbox-group>
      </template>
      <template #footer>
        <el-button :disabled="saving" @click="closePermissions">取消</el-button>
        <el-button type="primary" :disabled="!editorReady || !canManage" :loading="saving" @click="savePermissions">保存权限</el-button>
      </template>
    </el-dialog>
  </section>
</template>
