<script setup lang="ts">
import { computed, onMounted, reactive, ref, shallowRef } from 'vue';
import { ElAlert, ElButton, ElCard, ElCheckbox, ElCheckboxGroup, ElDatePicker, ElDialog, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox, ElOption, ElPagination, ElSelect, ElTable, ElTableColumn, ElTag } from 'element-plus';
import { Refresh, Search } from '@element-plus/icons-vue';
import { can, currentUser, errorText, request, StaleResponse } from '../api';
import { displayDate } from '../models';
import { dateFilters, useSystemPage, type DirectoryEntry, type ManagedUser } from '../system';

const emit = defineEmits<{ 'permissions-changed': [] }>();
const { records, total, page, size, busy, error, load, search, resize } = useSystemPage<ManagedUser>('users');
const filters = reactive({ username: '', status: '', from: null as Date | null, to: null as Date | null });
const actionError = ref('');
const statusUser = ref<number>();
const roleTarget = shallowRef<ManagedUser>();
const availableRoles = shallowRef<DirectoryEntry[]>([]);
const roleIds = ref<number[]>([]);
const rolesLoading = ref(false);
const rolesReady = ref(false);
const roleSaving = ref(false);
const roleError = ref('');
const disabledRoles = computed(() => roleTarget.value?.roles.filter(role => role.status === 'DISABLED') ?? []);
const canToggle = computed(() => can('cms:user:manage'));
const canAssignRoles = computed(() => can('cms:role:assign'));

function filter() {
  actionError.value = '';
  try {
    void search({ username: filters.username.trim(), status: filters.status, ...dateFilters(filters.from, filters.to) });
  } catch (failure) {
    actionError.value = errorText(failure);
  }
}

function reset() {
  Object.assign(filters, { username: '', status: '', from: null, to: null });
  filter();
}

async function changeStatus(user: ManagedUser) {
  if (statusUser.value !== undefined || !canToggle.value || user.id === currentUser.value?.userId) return;
  const status = user.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
  const action = status === 'DISABLED' ? '停用' : '启用';
  statusUser.value = user.id;
  actionError.value = '';
  try {
    try {
      await ElMessageBox.confirm(
        status === 'DISABLED'
          ? `确认停用「${user.username}」？该用户将无法继续使用现有会话。`
          : `确认启用「${user.username}」？`,
        `${action}账号`,
        { type: 'warning', confirmButtonText: `确认${action}`, cancelButtonText: '取消' }
      );
    } catch {
      return;
    }
    await request(`users/${user.id}/status`, { method: 'PUT', body: { status, version: user.version } });
    ElMessage.success(`账号已${action}`);
    await load();
  } catch (failure) {
    if (!(failure instanceof StaleResponse)) actionError.value = errorText(failure);
  } finally {
    statusUser.value = undefined;
  }
}

async function openRoles(user: ManagedUser) {
  if (!canAssignRoles.value || user.status !== 'ACTIVE' || roleTarget.value) return;
  roleTarget.value = user;
  roleIds.value = user.roles.filter(role => role.status === 'ENABLED').map(role => role.id);
  availableRoles.value = [];
  roleError.value = '';
  rolesReady.value = false;
  rolesLoading.value = true;
  try {
    const roles = await request<DirectoryEntry[]>('roles');
    if (roleTarget.value !== user) return;
    availableRoles.value = roles.filter(role => role.status === 'ENABLED');
    const availableIds = new Set(availableRoles.value.map(role => role.id));
    if (roleIds.value.some(id => !availableIds.has(id))) {
      roleError.value = '角色状态已变化。请刷新用户列表后重新分配。';
      return;
    }
    rolesReady.value = true;
  } catch (failure) {
    if (roleTarget.value === user && !(failure instanceof StaleResponse)) roleError.value = errorText(failure);
  } finally {
    if (roleTarget.value === user) rolesLoading.value = false;
  }
}

function closeRoles() {
  if (!roleSaving.value) roleTarget.value = undefined;
}

async function saveRoles() {
  const target = roleTarget.value;
  if (!target || !rolesReady.value || roleSaving.value || !canAssignRoles.value) return;
  roleSaving.value = true;
  roleError.value = '';
  try {
    await request(`users/${target.id}/roles`, { method: 'PUT', body: { roleIds: roleIds.value } });
    roleTarget.value = undefined;
    ElMessage.success('用户角色已更新');
    if (target.id === currentUser.value?.userId) emit('permissions-changed');
    await load();
  } catch (failure) {
    if (!(failure instanceof StaleResponse)) roleError.value = errorText(failure);
  } finally {
    roleSaving.value = false;
  }
}

onMounted(() => void load());
</script>

<template>
  <section>
    <header class="admin-page-heading"><h1>用户管理</h1></header>
    <el-alert v-if="actionError || error" :title="actionError || error" type="error" show-icon :closable="false" class="page-alert" />

    <el-card shadow="never" class="admin-panel admin-filter-panel">
      <el-form :model="filters" label-position="top" @submit.prevent="filter">
        <div class="admin-filter-grid">
          <el-form-item label="用户名">
            <el-input v-model="filters.username" name="userKeyword" aria-label="用户名筛选" placeholder="输入用户名" :maxlength="64" clearable />
          </el-form-item>
          <el-form-item label="状态">
            <el-select v-model="filters.status" aria-label="用户状态筛选" placeholder="全部状态" clearable>
              <el-option label="启用" value="ACTIVE" /><el-option label="停用" value="DISABLED" />
            </el-select>
          </el-form-item>
          <el-form-item label="创建起始时间">
            <el-date-picker v-model="filters.from" type="datetime" aria-label="创建起始时间" placeholder="不限" />
          </el-form-item>
          <el-form-item label="创建结束时间">
            <el-date-picker v-model="filters.to" type="datetime" aria-label="创建结束时间" placeholder="不限" />
          </el-form-item>
        </div>
        <div class="admin-filter-actions">
          <el-button type="primary" :icon="Search" native-type="submit" :loading="busy">查询</el-button>
          <el-button @click="reset">重置</el-button>
          <el-button :icon="Refresh" @click="load()">刷新</el-button>
        </div>
      </el-form>
    </el-card>

    <el-card shadow="never" class="admin-panel">
      <el-table :data="records" row-key="id" border stripe :empty-text="busy ? '正在加载用户…' : '没有符合条件的用户'">
        <el-table-column prop="username" label="用户名" min-width="140" />
        <el-table-column prop="displayName" label="显示名称" min-width="140" />
        <el-table-column label="状态" width="90">
          <template #default="{ row }"><el-tag :type="row.status === 'ACTIVE' ? 'success' : 'info'">{{ row.status === 'ACTIVE' ? '启用' : '停用' }}</el-tag></template>
        </el-table-column>
        <el-table-column label="已分配角色" min-width="200">
          <template #default="{ row }">
            <span v-if="!row.roles.length">—</span>
            <div v-else class="system-tag-list">
              <el-tag v-for="role in row.roles" :key="role.id" :type="role.status === 'DISABLED' ? 'info' : 'primary'">
                {{ role.name }}{{ role.status === 'DISABLED' ? '（停用）' : '' }}
              </el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="创建时间" width="180">
          <template #default="{ row }">{{ displayDate(row.createdAt) }}</template>
        </el-table-column>
        <!-- @vue-generic {ManagedUser} -->
        <el-table-column v-if="canToggle || canAssignRoles" label="操作" min-width="170">
          <template #default="{ row }">
            <el-button v-if="canToggle" link :type="row.status === 'ACTIVE' ? 'danger' : 'primary'" :disabled="row.id === currentUser?.userId || statusUser !== undefined" @click="changeStatus(row)">
              {{ row.status === 'ACTIVE' ? '停用' : '启用' }}
            </el-button>
            <el-button v-if="canAssignRoles" link type="primary" :disabled="row.status !== 'ACTIVE'" @click="openRoles(row)">分配角色</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination class="page-pagination" :current-page="page" :page-size="size" :page-sizes="[10, 20, 50, 100]" :total="total" layout="total, sizes, prev, pager, next" @current-change="load" @size-change="resize" />
    </el-card>

    <el-dialog :model-value="Boolean(roleTarget)" title="分配角色" width="520px" :close-on-click-modal="false" :close-on-press-escape="!roleSaving" :show-close="!roleSaving" @update:model-value="closeRoles">
      <template v-if="roleTarget">
        <p>{{ roleTarget.displayName }}（{{ roleTarget.username }}）</p>
        <el-alert v-if="roleError" :title="roleError" type="error" show-icon :closable="false" class="page-alert" />
        <el-alert v-if="disabledRoles.length" :title="`保存后的角色列表将移除停用角色 ${disabledRoles.map(role => role.name).join('、')}`" type="warning" :closable="false" class="page-alert" />
        <p v-if="rolesLoading" role="status">正在加载角色…</p>
        <template v-else-if="rolesReady">
          <el-checkbox-group v-if="availableRoles.length" v-model="roleIds" class="system-checklist" aria-label="选择用户角色" :disabled="roleSaving">
            <el-checkbox v-for="role in availableRoles" :key="role.id" :value="role.id">
              {{ role.name }} <code>{{ role.code }}</code>
            </el-checkbox>
          </el-checkbox-group>
          <p v-else>没有可分配的启用角色。</p>
        </template>
      </template>
      <template #footer>
        <el-button :disabled="roleSaving" @click="closeRoles">取消</el-button>
        <el-button type="primary" :disabled="!rolesReady || !canAssignRoles" :loading="roleSaving" @click="saveRoles">保存角色</el-button>
      </template>
    </el-dialog>
  </section>
</template>
