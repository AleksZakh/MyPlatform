import { defineEventHandler } from 'h3';
import { updateRegistryOrganization } from '../../../../services/ointo/registry';
export default defineEventHandler(updateRegistryOrganization);
